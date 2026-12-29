import { addDays, localDay } from './plan.mjs';
import { CHOICES, problems } from './parse.mjs';

export const levels = { unseen:'未学习', weak:'易错', learning:'熟悉', mastered:'已掌握' };
export const target = 3;

// Legacy records only prove the last result, except when every attempt was correct.
export function streakOf(mark) {
  if (!mark?.attempts) return 0;
  if (Number.isInteger(mark.streak)) return Math.max(0, Math.min(target, mark.correct, mark.streak));
  if (mark.needsReview) return 0;
  return Math.min(target, mark.attempts === mark.correct ? mark.correct : 1);
}

export function levelOf(mark) {
  if (!mark?.attempts) return 'unseen';
  if (mark.needsReview) return 'weak';
  return streakOf(mark) >= target ? 'mastered' : 'learning';
}

export function recordAttempt(mark, correct, time) {
  const streak = correct ? Math.min(target, streakOf(mark) + 1) : 0;
  return {
    ...mark, streak, lastAt:time, updatedAt:time, attempts:mark.attempts + 1, correct:mark.correct + Number(correct),
    lastWrongAt:correct ? lastMistake(mark) : time,
    needsReview:!correct || (mark.needsReview && streak < target)
  };
}

export function lastMistake(mark) {
  if (!mark) return 0;
  if (mark.lastWrongAt) return mark.lastWrongAt;
  return mark.needsReview && !streakOf(mark) ? mark.lastAt : 0;
}

// Merge imports the strongest available progress without adding duplicate attempts.
export function combineMark(local, incoming, mode) {
  if (!local || mode === 'overwrite') return incoming;
  if (mode === 'newer') {
    const localTime = local.updatedAt || local.lastAt;
    const savedTime = incoming.updatedAt || incoming.lastAt;
    if (localTime !== savedTime) return savedTime > localTime ? incoming : local;
    return incoming.attempts > local.attempts ? incoming : local;
  }
  const newer = incoming.lastAt > local.lastAt ||
    (incoming.lastAt === local.lastAt && incoming.attempts > local.attempts);
  const progress = newer ? incoming : local;
  const favorite = Boolean(local.favorite || incoming.favorite);
  const lastWrongAt = Math.max(lastMistake(local),lastMistake(incoming));
  if (!newer && local.favorite === favorite && lastMistake(local) === lastWrongAt) return local;
  return { ...progress, favorite, lastWrongAt, updatedAt:Math.max(local.updatedAt || local.lastAt, incoming.updatedAt || incoming.lastAt) };
}

export function reviewDay(mark) {
  if (!mark?.needsReview || !Number.isFinite(mark.lastAt) || mark.lastAt <= 0 || mark.lastAt > 8.64e15) return '';
  return addDays(localDay(new Date(mark.lastAt)), [0, 1, 3][streakOf(mark)] ?? 0);
}

export function reviewQueue(state, mistakes) {
  return [...state.byQuestion.values()]
    .filter(({ question }) => state.marks.get(question.id)?.[mistakes ? 'needsReview' : 'favorite'])
    .map(row => {
      const mark = state.marks.get(row.question.id);
      return { ...row, due:mistakes ? reviewDay(mark) : '', last:mark.lastAt, ready:!problems(row.question).length };
    })
    .sort((a,b) => a.due.localeCompare(b.due) || b.last - a.last);
}

// Original keys are permanent. Only the displayed order and labels change.
export function canShuffle(question) {
  if (question.type === 'judge' || question.options.length < 2) return false;
  const text = [question.stem, question.explanation, ...question.options.map(item => item.text)]
    .join('\n').normalize('NFKC');
  const position = /以上|上述|前述|上文|[上下](?:面|边|方)(?:的|所列|各|这|[一两二三四五六七八\d]|都|均|全|皆)|[前后上][一两二三四五六七八\d]+[个种项条者]|[前后]者|第[一二三四五六七八\d]+[个项]|(?:选项|答案)[1-8]|(?:above|preceding|previous)\b/iu;
  const letter = /(?:^|[^a-z])[a-h]{1,8}(?![a-z])/iu;
  return !position.test(text) && !letter.test(text);
}

export function optionOrders(ids, byQuestion, shuffle, previous = {}) {
  const orders = { ...previous };
  for (const id of ids) {
    if (Object.hasOwn(orders,id)) continue;
    const question = byQuestion.get(id)?.question;
    if (!question || !canShuffle(question)) continue;
    const keys = question.options.map(option => option.key);
    const arranged = shuffle(keys);
    if (arranged.join('') === keys.join('')) arranged.push(arranged.shift());
    orders[id] = arranged.join('');
  }
  return orders;
}

export function displayOptions(question, order) {
  const items = question.options;
  if (!order || order.length !== items.length || new Set(order).size !== items.length ||
      !items.every(item => order.includes(item.key))) {
    return items.map(item => ({...item, label:item.key}));
  }
  return [...order].map((key,index) => ({
    ...items.find(item => item.key === key), label:CHOICES[index]
  }));
}
