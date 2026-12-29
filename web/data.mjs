import { levelOf, recordAttempt, streakOf } from './study.mjs';
import { paperScore, examScope, restorePaper } from './exam.mjs';
import { fingerprint, normalizeQuestion, problems, MAX_QUESTIONS } from './parse.mjs';

import { localDay, dayCount, planKey } from './plan.mjs';

const databaseName = 'tixu-local';
const bundledBankUrl = null;
const stores = ['banks', 'marks', 'session', 'settings'];
const connection = new Promise((resolve, reject) => {
  const opening = indexedDB.open(databaseName, 1);
  opening.onupgradeneeded = () => {
    for (const name of stores) opening.result.createObjectStore(name, { keyPath: 'id' });
  };
  opening.onerror = () => reject(opening.error);
  opening.onsuccess = () => resolve(opening.result);
});

const read = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function transaction(names, mode, update) {
  const db = await connection;
  const tx = db.transaction(names, mode);
  const completed = new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error ?? new Error('存储事务已取消。'));
    tx.onerror = () => reject(tx.error);
  });
  completed.catch(() => {});
  try {
    const result = await update(Object.fromEntries(names.map((name) => [name, tx.objectStore(name)])));
    await completed;
    return result;
  } catch (error) {
    try { tx.abort(); } catch { /* Already committed or canceled. */ }
    throw error;
  }
}

export class UpdatedElsewhere extends Error {
  constructor() {
    super('另一个窗口更新了数据，已为你刷新。请重试。');
  }
}

export const newId = () => crypto.randomUUID();
const blankMark = (id) => ({ id, attempts: 0, correct: 0, favorite: false, needsReview: false, lastAt: 0 });

const examRange = IDBKeyRange.bound('exam-log:', 'exam-log:\uffff');

function archivePaper(settings, record, session) {
  // Keep full papers out of the score index loaded on every refresh.
  const id = 'paper:' + record.id;
  settings.put({ ...session, id, logId:record.id });
  settings.put({ ...record, archived:true });
}

export function readPaper(logId) {
  return transaction(['settings'], 'readonly', ({ settings }) => read(settings.get('paper:' + logId)));
}

async function preserveLastPapers() {
  await transaction(['session','settings'], 'readwrite', async ({session,settings}) => {
    if (await read(settings.get('paper-migration-140'))) return;
    const rounds = await read(session.getAll());
    const logs = await read(settings.getAll(examRange));
    for (const round of rounds) {
      if (round.mode !== 'exam' || !round.finishedAt || !round.cards) continue;
      const match = logs.find(row => !row.archived && row.bankId === (round.bankId || '') &&
        row.round === round.finishedAt && row.score === round.score && row.ids.every((id,i) => id === round.ids[i]));
      if (match) archivePaper(settings, match, round);
    }
    settings.put({id:'paper-migration-140'});
  });
}

export async function initialize() {
  await preserveLastPapers();
  if (!bundledBankUrl) return;
  const seeded = await transaction(['settings'], 'readonly', async ({ settings }) => read(settings.get('installed')));
  if (seeded) return;
  const response = await fetch(bundledBankUrl);
  if (!response.ok) throw new Error('预装题库读取失败。');
  const bank = await response.json();
  await transaction(['settings', 'banks'], 'readwrite', async ({ settings, banks }) => {
    if (await read(settings.get('installed'))) return;
    banks.add({ ...bank, rev: newId(), createdAt: Date.now(), updatedAt: Date.now() });
    settings.add({ id: 'installed' });
  });
}

export function slot(row) {
  if (row.mode === 'exam') return examScope(row.bankId);
  if (row.planUrl) return planKey(row.bankId);
  return ['sequence','shuffle'].includes(row.mode) ? row.mode : 'review';
}

export function setOptionPreference(enabled) {
  return transaction(['settings'], 'readwrite', ({settings}) =>
    read(settings.put({id:'shuffle-options', enabled})));
}

export function load() {
  return transaction(['banks', 'marks', 'session', 'settings'], 'readonly', async ({ banks, marks, session, settings }) => {
    const [bankRows, markRows, rounds, configs, exams, preference] = await Promise.all([
      read(banks.getAll()), read(marks.getAll()), read(session.getAll()), read(settings.getAll(IDBKeyRange.bound('plan:', 'plan:\uffff'))),
      read(settings.getAll(examRange)), read(settings.get('shuffle-options'))
    ]);
    bankRows.sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, 'zh-CN'));
    const plans = new Map(configs.filter((row) => row.id.startsWith('plan:')).map((row) => [row.id, row]));
    const sessions = new Map(rounds.map(row => [slot(row), row]));
    const current = rounds.sort((a,b) => (b.touched ?? b.startedAt) - (a.touched ?? a.startedAt))[0];
    const byId = new Map(markRows.map(row => [row.id,row]));
    for (const plan of plans.values()) plan.done ??= plan.ids.filter(id => byId.get(id)?.lastAt >= plan.createdAt);
    exams.sort((a,b) => a.round - b.round);
    return { shuffleOptions:preference?.enabled === true, exams, sessions, plans, banks: bankRows, marks:byId, session: current ?? null };
  });
}

export function savePlan(bankId, schedule, expected) {
  const id = planKey(bankId);
  return transaction(['settings', 'banks'], 'readwrite', async ({ settings, banks }) => {
    const current = await read(settings.get(id));
    if (current?.rev !== expected || (bankId && !await read(banks.getKey(bankId)))) throw new UpdatedElsewhere();
    if (!schedule) {
      settings.delete(id);
      return;
    }
    const { start, end, ids } = schedule;
    if (!dayCount(start, end)) throw new Error('完成日期应在开始当天或之后。');
    if (!ids.length) throw new Error('请先补全题目和答案。');
    settings.put({ id, bankId, start, end, ids, done: schedule.done ?? current?.done ?? [], auto: schedule.auto ?? current?.auto ?? false,
      history:schedule.history ?? {}, decisionDay:schedule.decisionDay, anchor: schedule.anchor ?? start, createdAt: schedule.restart ? Date.now() : current?.createdAt ?? Date.now(), rev: newId() });
  });
}

export function sourceFile(id) {
  return transaction(['settings'],'readonly',async ({settings}) => (await read(settings.get(id)))?.file);
}

export function saveBank(bank, expected, files = []) {
  return transaction(['banks','settings'], 'readwrite', async ({ banks,settings }) => {
    const existing = await read(banks.get(bank.id));
    if (existing?.rev !== expected) throw new UpdatedElsewhere();
    if (bank.questions.length > MAX_QUESTIONS) throw new Error('一个题库最多保存 10,000 题。');
    const saved = { ...bank, files:[...(bank.files ?? [])], updatedAt: Date.now(), rev: newId() };
    for (const file of files) {
      const id = 'file:' + newId();
      (saved.files ??= []).push({id,name:file.name});
      settings.put({id,file});
    }
    banks.put(saved);
    return saved;
  });
}

export function removeBank(bank) {
  return transaction(['banks', 'marks', 'session', 'settings'], 'readwrite', async ({ banks, marks, session, settings }) => {
    const [existing, rounds] = await Promise.all([read(banks.get(bank.id)), read(session.getAll())]);
    if (existing?.rev !== bank.rev) throw new UpdatedElsewhere();
    for (const file of existing.files ?? []) settings.delete(file.id);
    banks.delete(bank.id);
    settings.delete(planKey(bank.id));
    const overall = await read(settings.get(planKey()));
    if (overall) {
      const deleted = new Set(bank.questions.map((q) => q.id));
      const ids = overall.ids.filter((id) => !deleted.has(id));
      if (!ids.length && !overall.done?.some(q => !deleted.has(q))) settings.delete(overall.id);
      else settings.put({ ...overall, ids, done:overall.done?.filter(id => !deleted.has(id)),
        history:Object.fromEntries(Object.entries(overall.history ?? {}).filter(([id]) => !deleted.has(id))), rev:newId() });
    }
    const removed = new Set(existing.questions.map(question => question.id));
    for (const id of removed) marks.delete(id);
    for (const log of await read(settings.getAll(examRange))) {
      if (!log.ids.some(id => removed.has(id))) continue;
      settings.delete('paper:' + log.id);
      if (log.bankId === bank.id) settings.delete(log.id);
      else settings.put({ ...log, archived:false });
    }
    for (const current of rounds) {
    const ids = current.ids.filter((id) => !removed.has(id));
    if (ids.length === current.ids.length) continue;
    if (ids.length === 0 || current.mode === 'exam') {
      session.delete(current.id);
      continue;
    }
    const previous = ids.indexOf(current.ids[current.index]);
    const remaining = (entries) => Object.fromEntries(Object.entries(entries).filter(([id]) => !removed.has(id)));
    session.put({ ...current, ids, bankId: current.bankId === bank.id ? undefined : current.bankId, rev: newId(),
      index: previous >= 0 ? previous : Math.min(current.index, ids.length - 1),
      results: remaining(current.results), drafts: remaining(current.drafts) });
    }
  });
}

export function toggleFavorite(id, bankId) {
  return transaction(['banks', 'marks'], 'readwrite', async ({ banks, marks }) => {
    const [bank, existing] = await Promise.all([read(banks.get(bankId)), read(marks.get(id))]);
    if (!bank?.questions.some((question) => question.id === id)) throw new UpdatedElsewhere();
    const mark = existing ?? blankMark(id);
    mark.favorite = !mark.favorite;
    marks.put(mark);
    return mark;
  });
}

export function saveSession(next, expected, grade) {
  return transaction(['session', 'marks', 'banks', 'settings'], 'readwrite', async ({ session, marks, banks, settings }) => {
    const key = slot(next);
    const existing = await read(session.get(next.id ?? key));
    if (existing?.rev !== expected) throw new UpdatedElsewhere();
    const saved = { ...next, id: key, touched: Date.now(), rev: newId() };
    if (existing && existing.id !== key) session.delete(existing.id);
    let mark, plan;
    if (saved.mode === 'exam' && saved.finishedAt && !existing?.finishedAt) {
      if (!existing || existing.startedAt !== saved.startedAt) throw new UpdatedElsewhere();
      const entries = new Map(existing.cards.map(card => [card.question.id,card]));
      const { score, results } = paperScore(existing, entries);
      const record = {
        id:'exam-log:' + newId(), bankId:existing.bankId || '', title:existing.title,
        ids:existing.ids, round:saved.finishedAt, score, answered:existing.ids.filter(id=>existing.drafts[id]?.length).length
      };
      const existingMarks = await Promise.all(existing.ids.map(id => read(marks.get(id))));
      for (const [i,id] of existing.ids.entries()) {
        const entry = existingMarks[i] ?? blankMark(id);
        marks.put(recordAttempt(entry, results[id].correct, saved.finishedAt));
      }
      const submitted = { ...saved, results, score, logId:record.id };
      archivePaper(settings, record, submitted);
      session.put(submitted);
      return { session: submitted, record };
    }
    if (grade) {
      const [bank, previous] = await Promise.all([read(banks.get(grade.bankId)), read(marks.get(grade.id))]);
      if (!bank?.questions.some((question) => question.id === grade.id)) throw new UpdatedElsewhere();
      mark = recordAttempt(previous ?? blankMark(grade.id), grade.correct, Date.now());
      marks.put(mark);
      if (saved.planUrl) {
        plan = await read(settings.get(key));
        if (plan && plan.createdAt === saved.epoch && plan.ids.includes(grade.id) && !(plan.done ??= []).includes(grade.id)) {
          plan.done.push(grade.id);
          (plan.history ??= {})[grade.id] = localDay();
          plan.rev = newId();
          settings.put(plan);
        }
      }
    }
    session.put(saved);
    return { session: saved, mark, plan };
  });
}

export async function backupData(workspace) {
  const exams = await transaction(['settings'], 'readonly', ({settings}) => Promise.all(
    workspace.exams.map(async row => {
      if (!row.archived) return row;
      const paper = await read(settings.get('paper:' + row.id));
      if (!paper) return { ...row, archived:false };
      const { cards, ids, drafts, orders } = paper;
      return { ...row, paper:{ cards, ids, drafts, orders } };
    })
  ));
  return {
    format: 'tixu-backup', version: 1, exportedAt: new Date().toISOString(),
    banks: workspace.banks.map(({ id, title, source, createdAt, questions }) => ({ id, title, source, createdAt, questions })),
    marks: [...workspace.marks.values()],
    exams,
    plans: Array.from(workspace.plans.values(), ({ bankId, start, end, ids, createdAt, done, auto, anchor, history }) =>
      ({ bankId, start, end, ids, createdAt, done, auto, anchor, history }))
  };
}

function validBackupId(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/u.test(value) && !Object.hasOwn(Object.prototype, value);
}

export function mergeBackup(value) {
  if (value?.format !== 'tixu-backup' || value.version !== 1 || !Array.isArray(value.banks) || !Array.isArray(value.marks)) {
    throw new Error('请选择由题序导出的备份 JSON。');
  }
  if (value.banks.length > 200) throw new Error('一份备份最多恢复 200 个题库。');
  return transaction(['banks', 'marks', 'settings'], 'readwrite', async ({ banks, marks, settings }) => {
    const [present, oldMarks, oldSettings] = await Promise.all([read(banks.getAll()), read(marks.getAll()), read(settings.getAllKeys())]);
    const bankIds = new Set(present.map((bank) => bank.id));
    const questionIds = new Set(present.flatMap((bank) => bank.questions.map((question) => question.id)));
    const restored = new Map();
    const owners = new Map();
    const known = new Map(present.map((bank) => [bank.id, new Map(bank.questions.map((q) => [q.id, fingerprint(q)]))]));
    const usedMarks = new Set(oldMarks.map((mark) => mark.id));
    let importedBanks = 0;
    for (const bank of value.banks) {
      if (!bank || !validBackupId(bank.id) || typeof bank.title !== 'string' || !bank.title.trim() ||
          !Array.isArray(bank.questions) || bank.questions.length > MAX_QUESTIONS) continue;
      if (bankIds.has(bank.id)) {
        const matching = known.get(bank.id);
        for (const question of bank.questions) {
          if (question?.id && matching?.get(question.id) === fingerprint(normalizeQuestion(question))) {
            restored.set(question.id, question.id);
            owners.set(question.id, bank.id);
          }
        }
        continue;
      }
      const questions = [];
      for (const item of bank.questions) {
        if (!item || !validBackupId(item.id) || restored.has(item.id)) continue;
        const q = normalizeQuestion(item);
        if (!q.stem && q.options.length === 0) continue;
        const id = questionIds.has(item.id) ? newId() : item.id;
        questionIds.add(id);
        restored.set(item.id, id);
        owners.set(id, bank.id);
        questions.push({ ...q, id });
      }
      bankIds.add(bank.id);
      banks.add({ id: bank.id, title: bank.title.trim().slice(0, 80), source: String(bank.source ?? '').slice(0, 160),
        questions, createdAt: Number(bank.createdAt) || Date.now(), updatedAt: Date.now(), rev: newId() });
      importedBanks += 1;
    }
    let importedMarks = 0;
    for (const row of value.marks) {
      const id = restored.get(row?.id);
      if (!id || usedMarks.has(id)) continue;
      const attempts = Math.max(0, Math.trunc(Number(row.attempts) || 0));
      const correct = Math.min(attempts, Math.max(0, Math.trunc(Number(row.correct) || 0)));
      usedMarks.add(id);
      const needsReview = row.needsReview === true;
      const streak = streakOf({ attempts, correct, needsReview, streak:row.streak });
      marks.put({ id, attempts, correct, favorite:row.favorite === true, needsReview,
        streak:needsReview ? Math.min(2,streak) : streak, lastAt:Number(row.lastAt) || 0 });
      importedMarks += 1;
    }
    const occupied = new Set(oldSettings);
    let importedPlans = 0;
    for (const plan of Array.isArray(value.plans) ? value.plans : []) {
      if (!plan || typeof plan.bankId !== 'string' || (plan.bankId && !bankIds.has(plan.bankId)) ||
          !dayCount(plan.start, plan.end) || !Array.isArray(plan.ids)) continue;
      const id = planKey(plan.bankId);
      if (occupied.has(id)) continue;
      const ids = new Set();
      for (const original of plan.ids) {
        const mapped = restored.get(original);
        if (mapped && (!plan.bankId || owners.get(mapped) === plan.bankId)) ids.add(mapped);
      }
      if (!ids.size) continue;
      const createdAt = Number.isSafeInteger(plan.createdAt) && plan.createdAt > 0 ? plan.createdAt : Date.now();
      settings.put({ id, bankId: plan.bankId, ids: [...ids], start: plan.start, end: plan.end, createdAt,
        done: Array.isArray(plan.done) ? [...new Set(plan.done.map(q => restored.get(q)).filter(q => q && (!plan.bankId || owners.get(q) === plan.bankId)))] : undefined,
        history: Object.fromEntries(Object.entries(plan.history ?? {}).filter(([q,date]) => restored.has(q) && dayCount(plan.start,date) && dayCount(date,plan.end)).map(([q,date]) => [restored.get(q),date])),
        auto: plan.auto === true, anchor: dayCount(plan.anchor, plan.end) ? plan.anchor : plan.start, rev: newId() });
      occupied.add(id);
      importedPlans += 1;
    }
    for (const row of Array.isArray(value.exams) ? value.exams : []) {
      if (typeof row?.id !== 'string' || !row.id.startsWith('exam-log:') || !validBackupId(row.id.slice(9)) ||
          typeof row.title !== 'string' || typeof row.bankId !== 'string' ||
          (row.bankId && !bankIds.has(row.bankId)) || !Number.isInteger(row.score) || row.score < 0 || row.score > 25 ||
          !Number.isSafeInteger(row.round) || row.round <= 0 || row.round > 8.64e15 || !Array.isArray(row.ids) || row.ids.length !== 20) continue;
      const ids = row.ids.map(id => restored.get(id)).filter(id => id && (!row.bankId || owners.get(id) === row.bankId));
      if (new Set(ids).size !== 20) continue;
      const record = {id:row.id,bankId:row.bankId,title:row.title.slice(0,110),ids,round:row.round,score:row.score};
      if (occupied.has(row.id)) {
        const old = await read(settings.get(row.id));
        if (!row.paper || old.archived || old.bankId !== row.bankId || old.score !== row.score ||
            old.round !== row.round || !old.ids.every((id,i) => id === ids[i])) continue;
      }
      const paper = restorePaper(row.paper,record,owners);
      if (paper) archivePaper(settings,record,paper);
      else if (!occupied.has(row.id)) settings.add(record);
      occupied.add(row.id);
    }
    return { importedBanks, importedMarks, importedPlans };
  });
}

export function stats(questions, marks) {
  const result = { answered: 0, right: 0, attempts: 0, favorites: 0, wrong: 0, ready: 0, unseen:0, weak:0, learning:0, mastered:0 };
  for (const question of questions) {
    const entry = marks.get(question.id);
    if (entry?.attempts) result.answered += 1;
    result.right += entry?.correct ?? 0;
    result.attempts += entry?.attempts ?? 0;
    result.favorites += Number(Boolean(entry?.favorite));
    result.wrong += Number(Boolean(entry?.needsReview));
    if (!problems(question).length) {
      result.ready += 1;
      result[levelOf(entry)] += 1;
    }
  }
  return result;
}

export function shuffled(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const at = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[at]] = [copy[at], copy[index]];
  }
  return copy;
}

