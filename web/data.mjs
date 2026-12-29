import { combineMark, lastMistake, levelOf, recordAttempt, streakOf } from './study.mjs';
import { paperScore, examScope, restorePaper } from './exam.mjs';
import { normalizeQuestion, problems, MAX_QUESTIONS } from './parse.mjs';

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

async function preserveStudyHistory(settings,plan) {
  const records = new Map();
  for (const [id,day] of Object.entries(plan?.history ?? {})) {
    if (!dayCount(day,day)) continue;
    if (!records.has(day)) records.set(day,[]);
    records.get(day).push(id);
  }
  for (const [day,ids] of records) {
    const id = dayKey(plan.bankId,day);
    const previous = await read(settings.get(id));
    const combined = [...new Set([...(previous?.ids ?? []),...ids])];
    if (combined.length !== previous?.ids.length) settings.put({id,day,bankId:plan.bankId,ids:combined});
  }
}

export async function initialize() {
  await preserveLastPapers();
  await transaction(['settings'],'readwrite',async ({settings}) => {
    if (await read(settings.get('history-migration-141'))) return;
    for (const plan of await read(settings.getAll(prefixRange('plan:')))) await preserveStudyHistory(settings,plan);
    for (const row of await read(settings.getAll(examRange))) {
      if (!row.archived || row.answeredIds) continue;
      const paper = await read(settings.get('paper:'+row.id));
      if (!paper?.drafts) continue;
      const answeredIds = row.ids.filter(id => paper.drafts[id]?.length);
      settings.put({...row,answeredIds,answered:answeredIds.length});
    }
    settings.put({id:'history-migration-141'});
  });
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

const prefixRange = prefix => IDBKeyRange.bound(prefix,prefix+'\uffff');
const dayKey = (bankId, day) => 'practice-day:' + (bankId || '') + ':' + day;

async function workspaceRows({ banks, marks, session, settings }) {
  const [allBanks, markRows, rounds, configs, logs, preference, checkpoints, activity] = await Promise.all([
    read(banks.getAll()), read(marks.getAll()), read(session.getAll()),
    read(settings.getAll(prefixRange('plan:'))), read(settings.getAll(examRange)),
    read(settings.get('shuffle-options')), read(settings.getAll(prefixRange('checkpoint:'))),
    read(settings.getAll(prefixRange('practice-day:')))
  ]);
  const trash = allBanks.filter(bank => bank.trashedAt).sort((a,b) => b.trashedAt - a.trashedAt);
  const visible = allBanks.filter(bank => !bank.trashedAt);
  visible.sort((a,b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title,'zh-CN'));
  const hidden = new Set(trash.map(bank => bank.id));
  const removed = new Set(trash.flatMap(bank => bank.questions.map(q => q.id)));
  const active = id => !removed.has(id);
  const inScope = row => !hidden.has(row.bankId);
  const byId = new Map(markRows.filter(mark => active(mark.id)).map(row => [row.id,row]));
  const plans = new Map();
  for (const row of configs.filter(inScope)) {
    row.ids = row.ids.filter(active);
    row.done = (row.done ?? row.ids.filter(id => byId.get(id)?.lastAt >= row.createdAt)).filter(active);
    row.history = Object.fromEntries(Object.entries(row.history ?? {}).filter(([id]) => active(id)));
    if (row.ids.length || row.done.length) plans.set(row.id,row);
  }
  const sessions = new Map(rounds.filter(inScope).map(row => [slot(row),row]));
  const current = [...sessions.values()].sort((a,b) => (b.touched ?? b.startedAt) - (a.touched ?? a.startedAt))[0];
  const exams = logs.filter(inScope).sort((a,b) => a.round - b.round);
  for (const row of exams) {
    if (!row.ids.some(id => removed.has(id))) continue;
    row.archived = false;
    row.ids = row.ids.filter(active);
    if (row.answeredIds) row.answeredIds = row.answeredIds.filter(active);
  }
  const days = activity.filter(inScope).map(row => ({...row,ids:row.ids.filter(active)})).filter(row => row.ids.length);
  checkpoints.sort((a,b) => b.time - a.time);
  return { shuffleOptions:preference?.enabled === true, exams, sessions, plans, banks:visible,
    marks:byId, session:current ?? null, trash, checkpoints, days };
}

export function load() {
  return transaction(stores,'readonly',workspaceRows);
}

export function savePlan(bankId, schedule, expected) {
  const id = planKey(bankId);
  return transaction(['settings', 'banks'], 'readwrite', async ({ settings, banks }) => {
    const current = await read(settings.get(id));
    if (current?.rev !== expected || (bankId && !await read(banks.getKey(bankId)))) throw new UpdatedElsewhere();
    if (!schedule || schedule.restart) await preserveStudyHistory(settings,current);
    if (!schedule) {
      settings.delete(id);
      return;
    }
    const { start, end, ids } = schedule;
    if (!dayCount(start, end)) throw new Error('完成日期应在开始当天或之后。');
    if (!ids.length) throw new Error('请先补全题目和答案。');
    settings.put({ id, bankId, start, end, ids, updatedAt:Date.now(), done: schedule.done ?? current?.done ?? [], auto: schedule.auto ?? current?.auto ?? false,
      history:schedule.history ?? (schedule.restart ? {} : current?.history ?? {}), decisionDay:schedule.decisionDay, anchor: schedule.anchor ?? start, createdAt: schedule.restart ? Date.now() : current?.createdAt ?? Date.now(), rev: newId() });
  });
}

export function sourceFile(id) {
  return transaction(['settings'],'readonly',async ({settings}) => (await read(settings.get(id)))?.file);
}

function gradedContent(question) {
  return JSON.stringify([question.type,question.stem,question.options,question.answer]);
}

// An exam is frozen at draw time. Live practice must follow a corrected question.
async function invalidateAnswers(session, changed) {
  if (!changed.size) return;
  for (const round of await read(session.getAll())) {
    if (round.mode === 'exam' || !round.ids.some(id => changed.has(id))) continue;
    for (const id of changed) {
      delete round.results[id];
      delete round.drafts[id];
      if (round.orders) delete round.orders[id];
    }
    session.put({ ...round, rev:newId() });
  }
}

export function saveBank(bank, expected, files = []) {
  return transaction(['banks','settings','session'], 'readwrite', async ({ banks,settings,session }) => {
    const existing = await read(banks.get(bank.id));
    if (existing?.rev !== expected) throw new UpdatedElsewhere();
    if (bank.questions.length > MAX_QUESTIONS) throw new Error('一个题库最多保存 10,000 题。');
    if (existing) {
      const previous = new Map(existing.questions.map(q => [q.id,q]));
      const changed = bank.questions.filter(q => previous.has(q.id) &&
        gradedContent(previous.get(q.id)) !== gradedContent(q));
      await invalidateAnswers(session, new Set(changed.map(q => q.id)));
    }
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

function pruneRounds(session, rounds, removed) {
  for (const round of rounds) {
    const ids = round.ids.filter(id => !removed.has(id));
    if (ids.length === round.ids.length) continue;
    if (!ids.length || round.mode === 'exam') {
      session.delete(round.id);
      continue;
    }
    const position = ids.indexOf(round.ids[round.index]);
    const keep = entries => Object.fromEntries(Object.entries(entries).filter(([id]) => !removed.has(id)));
    session.put({ ...round, ids, rev:newId(), index:position >= 0 ? position : Math.min(round.index,ids.length-1),
      results:keep(round.results), drafts:keep(round.drafts), orders:round.orders && keep(round.orders) });
  }
}

async function forgetQuestions({settings,marks,session}, removed) {
  if (!removed.size) return;
  for (const id of removed) marks.delete(id);
  for (const plan of await read(settings.getAll(prefixRange('plan:')))) {
    const keep = id => !removed.has(id);
    if (![...plan.ids,...(plan.done ?? [])].some(id => removed.has(id))) continue;
    const ids = plan.ids.filter(keep);
    const done = plan.done?.filter(keep);
    if (!ids.length && !done?.length) settings.delete(plan.id);
    else settings.put({...plan, ids, done, rev:newId(),
      history:Object.fromEntries(Object.entries(plan.history ?? {}).filter(([id]) => keep(id)))});
  }
  for (const day of await read(settings.getAll(prefixRange('practice-day:')))) {
    const ids = day.ids.filter(id => !removed.has(id));
    if (!ids.length) settings.delete(day.id);
    else if (ids.length !== day.ids.length) settings.put({...day,ids});
  }
  for (const log of await read(settings.getAll(examRange))) {
    if (!log.ids.some(id => removed.has(id))) continue;
    settings.delete('paper:' + log.id);
    settings.put({...log, archived:false, ids:log.ids.filter(id => !removed.has(id)),
      answeredIds:log.answeredIds?.filter(id => !removed.has(id))});
  }
  pruneRounds(session,await read(session.getAll()),removed);
}

export function manageBanks(selected, operation) {
  if (!selected.length || !['trash','restore','purge'].includes(operation)) throw new Error('请先选择题库。');
  return transaction(stores,'readwrite',async db => {
    const {banks,settings,session} = db;
    const rows = await Promise.all(selected.map(item => read(banks.get(item.id))));
    const removed = new Set();
    const now = Date.now();
    for (const [i,bank] of rows.entries()) {
      if (!bank || bank.rev !== selected[i].rev || Boolean(bank.trashedAt) !== (operation !== 'trash')) throw new UpdatedElsewhere();
      if (operation === 'purge') {
        for (const file of bank.files ?? []) settings.delete(file.id);
        banks.delete(bank.id);
        settings.delete(planKey(bank.id));
      } else {
        banks.put({...bank, trashedAt:operation === 'trash' ? now : 0, rev:newId()});
      }
      for (const q of bank.questions) removed.add(q.id);
    }
    if (operation === 'trash') pruneRounds(session,await read(session.getAll()),removed);
    if (operation === 'purge') {
      await forgetQuestions(db,removed);
      const targets = new Set(rows.map(item => item.id));
      for (const log of await read(settings.getAll(examRange))) {
        if (targets.has(log.bankId)) settings.delete(log.id);
      }
    }
  });
}

export function removeBank(bank) {
  return manageBanks([bank],'trash');
}

export function dismissMistake(id, expected) {
  return transaction(['marks'],'readwrite',async ({marks}) => {
    const mark = await read(marks.get(id));
    if (!mark?.needsReview || mark.lastAt !== expected) throw new UpdatedElsewhere();
    const saved = {...mark, lastWrongAt:lastMistake(mark), needsReview:false, updatedAt:Date.now()};
    marks.put(saved);
    return saved;
  });
}

export function toggleFavorite(id, bankId) {
  return transaction(['banks', 'marks'], 'readwrite', async ({ banks, marks }) => {
    const [bank, existing] = await Promise.all([read(banks.get(bankId)), read(marks.get(id))]);
    if (!bank || bank.trashedAt || !bank.questions.some((question) => question.id === id)) throw new UpdatedElsewhere();
    const mark = existing ?? blankMark(id);
    mark.favorite = !mark.favorite;
    mark.updatedAt = Date.now();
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
    let mark, plan, activity;
    if (saved.mode === 'exam' && saved.finishedAt && !existing?.finishedAt) {
      if (!existing || existing.startedAt !== saved.startedAt) throw new UpdatedElsewhere();
      const entries = new Map(existing.cards.map(card => [card.question.id,card]));
      const { score, results } = paperScore(existing, entries);
      const answeredIds = existing.ids.filter(id => results[id].chosen.length);
      const record = {
        id:'exam-log:' + newId(), bankId:existing.bankId || '', title:existing.title,
        ids:existing.ids, round:saved.finishedAt, score, answered:answeredIds.length, answeredIds
      };
      const existingMarks = await Promise.all(answeredIds.map(id => read(marks.get(id))));
      for (const [i,id] of answeredIds.entries()) {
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
      if (!bank || bank.trashedAt || (grade.bankRev && grade.bankRev !== bank.rev) || !bank.questions.some((question) => question.id === grade.id)) throw new UpdatedElsewhere();
      mark = recordAttempt(previous ?? blankMark(grade.id), grade.correct, Date.now());
      marks.put(mark);
      if (saved.planUrl) {
        plan = await read(settings.get(key));
        if (plan && plan.createdAt === saved.epoch) {
          const day = localDay();
          const id = dayKey(plan.bankId,day);
          activity = await read(settings.get(id)) ?? { id,day,bankId:plan.bankId,ids:[] };
          if (!activity.ids.includes(grade.id)) {
            activity.ids.push(grade.id);
            settings.put(activity);
          }
          if (plan.ids.includes(grade.id) && !(plan.done ??= []).includes(grade.id)) {
            plan.done.push(grade.id);
            (plan.history ??= {})[grade.id] = day;
            plan.rev = newId();
            plan.updatedAt = mark.lastAt;
            settings.put(plan);
          }
        }
      }
    }
    session.put(saved);
    return { session: saved, mark, plan, activity };
  });
}

async function buildBackup(workspace,settings) {
  const exams = await Promise.all(
    workspace.exams.map(async row => {
      if (!row.archived) return row;
      const paper = await read(settings.get('paper:' + row.id));
      if (!paper) return { ...row, archived:false };
      const { cards, ids, drafts, orders } = paper;
      return { ...row, paper:{ cards, ids, drafts, orders } };
    })
  );
  return {
    format: 'tixu-backup', version: 1, exportedAt: new Date().toISOString(),
    banks: workspace.banks.map(({ id, title, source, createdAt, updatedAt, questions }) => ({ id, title, source, createdAt, updatedAt, questions })),
    marks: [...workspace.marks.values()],
    exams, days:workspace.days ?? [],
    plans: Array.from(workspace.plans.values(), ({ bankId, start, end, ids, createdAt, updatedAt, done, auto, anchor, history }) =>
      ({ bankId, start, end, ids, createdAt, updatedAt, done, auto, anchor, history }))
  };
}

export function backupData(workspace, selected) {
  if (!selected) return transaction(['settings'],'readonly',({settings}) => buildBackup(workspace,settings));
  const banks = workspace.banks.filter(bank => selected.has(bank.id));
  const ids = new Set(banks.flatMap(bank => bank.questions.map(question => question.id)));
  const inSelection = row => selected.has(row.bankId);
  const subset = {
    banks,
    marks:new Map([...workspace.marks].filter(([id]) => ids.has(id))),
    plans:new Map([...workspace.plans].filter(([,plan]) => inSelection(plan))),
    days:workspace.days.filter(inSelection),
    exams:workspace.exams.filter(inSelection)
  };
  return transaction(['settings'],'readonly',({settings}) => buildBackup(subset,settings));
}

function deleteCheckpoint(settings,id) {
  settings.delete(id);
  settings.delete('snapshot:'+id);
}

async function checkpoint(db, reason) {
  const workspace = await workspaceRows(db);
  if (!workspace.banks.length && !workspace.exams.length) return;
  const id = 'checkpoint:' + (reason === 'restore' ? 'restore' : localDay());
  const time = Date.now();
  const value = await buildBackup(workspace,db.settings);
  db.settings.put({id:'snapshot:'+id, value});
  db.settings.put({id, time, reason, count:value.banks.length});
  if (reason !== 'restore') {
    const earlier = workspace.checkpoints.filter(item => item.id !== id && item.reason !== 'restore');
    for (const item of earlier.slice(2)) deleteCheckpoint(db.settings,item.id);
  }
}

export function autoBackup() {
  return transaction(stores,'readwrite',db => checkpoint(db,'daily'));
}

export function localBackup(id, remove = false) {
  if (!id.startsWith('checkpoint:')) throw new Error('无效备份');
  return transaction(['settings'],remove ? 'readwrite' : 'readonly',async ({settings}) => {
    if (remove) return deleteCheckpoint(settings,id);
    const saved = await read(settings.get('snapshot:'+id));
    if (!saved) throw new Error('这份备份已不存在。');
    return saved.value;
  });
}

function validBackupId(value) {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/u.test(value) && !Object.hasOwn(Object.prototype, value);
}

function timestamp(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 8.64e15 ? value : 0;
}

function restoreBanks(db, value, present, mode) {
  const existing = new Map(present.map(bank => [bank.id,bank]));
  const occupied = new Set(present.flatMap(bank => bank.questions.map(question => question.id)));
  const restored = new Map();
  const owners = new Map();
  const processed = new Set();
  const removed = new Set();
  const changed = new Set();
  const reset = new Set();
  let importedBanks = 0;
  let addedQuestions = 0;

  for (const bank of value.banks) {
    if (!bank || !validBackupId(bank.id) || typeof bank.title !== 'string' || !bank.title.trim() ||
        !Array.isArray(bank.questions) || bank.questions.length > MAX_QUESTIONS || processed.has(bank.id)) {
      throw new Error('备份中的题库无效或重复，已取消恢复。');
    }
    processed.add(bank.id);
    const local = existing.get(bank.id);
    const previous = new Map((local?.questions ?? []).map(q => [q.id,q]));
    const overwrite = mode === 'overwrite';
    const savedTime = timestamp(bank.updatedAt) || timestamp(bank.createdAt);
    const preferSaved = !local || overwrite || (mode === 'newer' && savedTime > local.updatedAt);
    const questions = overwrite ? new Map() : new Map(previous);
    for (const item of bank.questions) {
      if (!validBackupId(item?.id) || restored.has(item.id)) throw new Error('题号无效或重复，已取消恢复。');
      const old = previous.get(item.id);
      const id = !old && occupied.has(item.id) ? newId() : item.id;
      occupied.add(id);
      restored.set(item.id,id);
      owners.set(id,bank.id);
      if (old && !preferSaved) continue;
      const q = normalizeQuestion(item);
      if (!q.stem && !q.options.length) throw new Error('备份里有空题，已取消恢复。');
      if (!old) addedQuestions++;
      else if (gradedContent(q) !== gradedContent(old)) changed.add(id);
      questions.set(id,{...q,id});
    }
    if (questions.size > MAX_QUESTIONS) throw new Error('合并后单个题库超过 10,000 题。');
    if (overwrite) {
      for (const id of previous.keys()) {
        reset.add(id);
        if (!questions.has(id)) removed.add(id);
      }
    }
    if (!preferSaved && !local.trashedAt && questions.size === previous.size) continue;
    const base = preferSaved ? {
      id:bank.id, title:bank.title.trim().slice(0,80), source:String(bank.source ?? '').slice(0,160),
      createdAt:timestamp(bank.createdAt) || Date.now(), files:local?.files ?? []
    } : local;
    db.banks.put({...base, questions:[...questions.values()], trashedAt:0, rev:newId(),
      updatedAt:preferSaved ? savedTime || Date.now() : local.updatedAt});
    if (!local || local.trashedAt) importedBanks++;
  }
  return {restored,owners,processed,removed,changed,reset,importedBanks,addedQuestions};
}

function restoreMarks(marks, rows, oldMarks, restored, mode) {
  const used = new Map(oldMarks.map(mark => [mark.id,mark]));
  let imported = 0;
  for (const row of rows) {
    const id = restored.get(row?.id);
    if (!id) continue;
    if (!Number.isSafeInteger(row.attempts) || row.attempts < 0 ||
        !Number.isSafeInteger(row.correct) || row.correct < 0 || row.correct > row.attempts) {
      throw new Error('练习次数有误，已取消恢复。');
    }
    const {attempts,correct} = row;
    const lastAt = timestamp(row.lastAt);
    const needsReview = row.needsReview === true;
    const streak = streakOf({attempts,correct,needsReview,streak:row.streak});
    const incoming = {id, attempts, correct, favorite:row.favorite === true, needsReview, lastAt,
      lastWrongAt:timestamp(row.lastWrongAt), updatedAt:timestamp(row.updatedAt) || lastAt,
      streak:needsReview ? Math.min(2,streak) : streak};
    const local = used.get(id);
    const mark = combineMark(local,incoming,mode);
    if (mark === local) continue;
    used.set(id,mark);
    marks.put(mark);
    imported++;
  }
  return imported;
}

async function restoreSchedule({settings,session},value,context,mode) {
  const {restored,owners,processed} = context;
  const mapIds = (ids,bankId) => [...new Set(ids.map(id => restored.get(id))
    .filter(id => id && (!bankId || owners.get(id) === bankId)))];
  let imported = 0;
  for (const plan of Array.isArray(value.plans) ? value.plans : []) {
    if (!plan || typeof plan.bankId !== 'string' || (plan.bankId && !processed.has(plan.bankId)) ||
        !dayCount(plan.start,plan.end) || !Array.isArray(plan.ids)) continue;
    const id = planKey(plan.bankId);
    const local = await read(settings.get(id));
    const createdAt = timestamp(plan.createdAt) || Date.now();
    const updatedAt = timestamp(plan.updatedAt) || createdAt;
    if (local && mode === 'newer' && updatedAt <= (local.updatedAt || local.createdAt)) continue;
    const ids = mapIds(plan.ids,plan.bankId);
    const done = Array.isArray(plan.done) ? mapIds(plan.done,plan.bankId) : [];
    if (!ids.length && !done.length) continue;
    const history = Object.fromEntries(Object.entries(plan.history ?? {})
      .filter(([q,date]) => restored.has(q) && dayCount(date,date) && (!plan.bankId || owners.get(restored.get(q)) === plan.bankId))
      .map(([q,date]) => [restored.get(q),date]));
    await preserveStudyHistory(settings,{bankId:plan.bankId,history});
    if (local && mode === 'merge') {
      if (local.createdAt !== createdAt) continue;
      const completed = new Set([...(local.done ?? []),...done]);
      const remaining = new Set([...local.ids,...ids].filter(q => !completed.has(q)));
      settings.put({...local,done:[...completed],ids:[...remaining],history:{...history,...local.history},
        updatedAt:Math.max(updatedAt,local.updatedAt || 0),rev:newId()});
    } else {
      if (local) session.delete(id);
      const anchor = dayCount(plan.start,plan.anchor) && dayCount(plan.anchor,plan.end) ? plan.anchor : plan.start;
      settings.put({id,bankId:plan.bankId,start:plan.start,end:plan.end,ids,createdAt,updatedAt,
        done:Array.isArray(plan.done) ? done : undefined,history,auto:plan.auto === true,anchor,rev:newId()});
    }
    imported++;
  }
  for (const row of Array.isArray(value.days) ? value.days : []) {
    if (!row || !dayCount(row.day,row.day) || !Array.isArray(row.ids) || typeof row.bankId !== 'string' ||
        (row.bankId && !processed.has(row.bankId))) continue;
    const id = dayKey(row.bankId,row.day);
    const saved = mapIds(row.ids,row.bankId);
    const local = await read(settings.get(id));
    const ids = [...new Set([...(local?.ids ?? []),...saved])];
    if (ids.length) settings.put({id,bankId:row.bankId,day:row.day,ids});
  }
  return imported;
}

export function mergeBackup(value, mode = 'merge') {
  if (value?.format !== 'tixu-backup' || value.version !== 1 || !Array.isArray(value.banks) || !Array.isArray(value.marks) ||
      !['merge','newer','overwrite'].includes(mode)) throw new Error('请选择有效的题序备份和恢复方式。');
  if (value.banks.length > 200) throw new Error('一份备份最多恢复 200 个题库。');
  return transaction(stores,'readwrite',async db => {
    const {banks,marks,session,settings} = db;
    // The rollback point and the import commit together, even on a quota error.
    await checkpoint(db,'restore');
    const [present,oldMarks] = await Promise.all([read(banks.getAll()),read(marks.getAll())]);
    const context = restoreBanks(db,value,present,mode);
    const {restored,owners,processed,removed,changed,reset,importedBanks,addedQuestions} = context;
    if (mode === 'overwrite') {
      for (const id of reset) marks.delete(id);
      for (const bankId of processed) settings.delete(planKey(bankId));
      pruneRounds(session,await read(session.getAll()),reset);
    }
    await forgetQuestions(db,removed);
    await invalidateAnswers(session,changed);
    const importedMarks = restoreMarks(marks,value.marks,oldMarks,restored,mode);
    const importedPlans = await restoreSchedule(db,value,context,mode);
    const occupied = new Set(await read(settings.getAllKeys()));
    const bankIds = new Set([...present.map(bank => bank.id),...processed]);
    for (const row of Array.isArray(value.exams) ? value.exams : []) {
      if (typeof row?.id !== 'string' || !row.id.startsWith('exam-log:') || !validBackupId(row.id.slice(9)) ||
          typeof row.title !== 'string' || typeof row.bankId !== 'string' ||
          (row.bankId && !bankIds.has(row.bankId)) || !Number.isInteger(row.score) || row.score < 0 || row.score > 25 ||
          !Number.isSafeInteger(row.round) || row.round <= 0 || row.round > 8.64e15 || !Array.isArray(row.ids) || row.ids.length > 20) continue;
      const ids = row.ids.map(id => restored.get(id)).filter(id => id && (!row.bankId || owners.get(id) === row.bankId));
      const record = {id:row.id,bankId:row.bankId,title:row.title.slice(0,110),ids,round:row.round,score:row.score};
      if (Array.isArray(row.answeredIds)) {
        const answered = new Set(row.answeredIds.map(id => restored.get(id)));
        record.answeredIds = ids.filter(id => answered.has(id));
        record.answered = record.answeredIds.length;
      } else if (Number.isInteger(row.answered)) record.answered = row.answered;
      if (occupied.has(row.id)) {
        const old = await read(settings.get(row.id));
        if (!row.paper || old.archived || old.bankId !== row.bankId || old.score !== row.score ||
            old.round !== row.round || !old.ids.every(id => ids.includes(id))) continue;
      }
      const paper = new Set(ids).size === 20 ? restorePaper(row.paper,record,owners) : null;
      if (paper) {
        record.answeredIds = ids.filter(id => paper.drafts[id].length);
        record.answered = record.answeredIds.length;
      }
      if (paper) archivePaper(settings,record,paper);
      else if (!occupied.has(row.id)) settings.add(record);
      occupied.add(row.id);
    }
    return { importedBanks, addedQuestions, importedMarks, importedPlans };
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

