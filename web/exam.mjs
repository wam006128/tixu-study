import { fingerprint, problems } from './parse.mjs';

export const PAPER_SIZE = 20;
export const MAX_SCORE = 25;
export const examScope = (bankId = '') => 'exam:' + bankId;
export const examUrl = (bankId = '') => '#exam' + (bankId ? '/' + encodeURIComponent(bankId) : '');

export function verdict(score) {
  if (score === MAX_SCORE) return '通过';
  if (score > 20) return '可惜';
  if (score >= 15) return '勉勉强强';
  return '勤加练习';
}

// History is chronological. Each question competes with others of the same type.
export function examPool(banks, records, bankId = '') {
  const counts = new Map();
  const last = new Map();
  for (const record of records) {
    for (const id of record.ids) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
      last.set(id, record.round);
    }
  }
  const pool = { single:[], multiple:[] };
  const seen = new Map();
  for (const bank of banks) {
    if (bankId && bank.id !== bankId) continue;
    for (const question of bank.questions) {
      if (!['single', 'multiple'].includes(question.type) || problems(question).length) continue;
      const hash = fingerprint(question);
      const prior = seen.get(hash);
      const count = counts.get(question.id) ?? 0;
      if (prior) {
        prior.count += count;
        prior.last = Math.max(prior.last, last.get(question.id) ?? 0);
        continue;
      }
      const item = { id:question.id, count, last:last.get(question.id) ?? 0 };
      seen.set(hash,item);
      pool[question.type].push(item);
    }
  }
  return pool;
}

export function drawExam(pool, shuffle) {
  function pick(items, required) {
    if (items.length < required) throw new Error('选择题数量不足，请换一个范围或导入更多题目。');
    // Shuffle before sorting so ties remain random. New questions always come first.
    return shuffle(items).sort((a,b) => a.count - b.count || a.last - b.last)
      .slice(0,required).map(item => item.id);
  }
  return [...shuffle(pick(pool.single,15)), ...shuffle(pick(pool.multiple,5))];
}

export function paperScore(round, byQuestion) {
  if (round.ids.length !== PAPER_SIZE || new Set(round.ids).size !== PAPER_SIZE) {
    throw new Error('试卷不完整，请重新组卷。');
  }
  let score = 0;
  const results = {};
  for (const [index,id] of round.ids.entries()) {
    const question = byQuestion.get(id)?.question;
    if (!question || question.type !== (index < 15 ? 'single' : 'multiple') || problems(question).length) {
      throw new Error('本轮试题已变动，请重新组卷。');
    }
    const chosen = [...(round.drafts[id] ?? [])].sort();
    const answer = [...question.answer].sort();
    const correct = chosen.length === answer.length && answer.every((key,i) => key === chosen[i]);
    if (correct) score += index < 15 ? 1 : 2;
    results[id] = { chosen, answer, correct };
  }
  return { score, results };
}

export function fullStreak(records) {
  let streak = 0;
  for (const row of records) streak = row.score === MAX_SCORE ? streak + 1 : 0;
  return streak;
}
