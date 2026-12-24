import { fingerprint, normalizeQuestion, problems, MAX_QUESTIONS } from './parse.mjs';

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

export async function initialize() {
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

export function load() {
  return transaction(['banks', 'marks', 'session'], 'readonly', async ({ banks, marks, session }) => {
    const [bankRows, markRows, current] = await Promise.all([
      read(banks.getAll()), read(marks.getAll()), read(session.get('current'))
    ]);
    bankRows.sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title, 'zh-CN'));
    return { banks: bankRows, marks: new Map(markRows.map((mark) => [mark.id, mark])), session: current ?? null };
  });
}

export function saveBank(bank, expected) {
  return transaction(['banks'], 'readwrite', async ({ banks }) => {
    const existing = await read(banks.get(bank.id));
    if (existing?.rev !== expected) throw new UpdatedElsewhere();
    if (bank.questions.length > MAX_QUESTIONS) throw new Error('一个题库最多保存 10,000 题。');
    const saved = { ...bank, updatedAt: Date.now(), rev: newId() };
    banks.put(saved);
    return saved;
  });
}

export function removeBank(bank) {
  return transaction(['banks', 'marks', 'session'], 'readwrite', async ({ banks, marks, session }) => {
    const [existing, current] = await Promise.all([read(banks.get(bank.id)), read(session.get('current'))]);
    if (existing?.rev !== bank.rev) throw new UpdatedElsewhere();
    banks.delete(bank.id);
    for (const question of existing.questions) marks.delete(question.id);
    if (!current) return;
    const removed = new Set(existing.questions.map((question) => question.id));
    const ids = current.ids.filter((id) => !removed.has(id));
    if (ids.length === current.ids.length) return;
    if (ids.length === 0) {
      session.delete('current');
      return;
    }
    const previous = ids.indexOf(current.ids[current.index]);
    const remaining = (entries) => Object.fromEntries(Object.entries(entries).filter(([id]) => !removed.has(id)));
    session.put({ ...current, ids, bankId: current.bankId === bank.id ? undefined : current.bankId, rev: newId(),
      index: previous >= 0 ? previous : Math.min(current.index, ids.length - 1),
      results: remaining(current.results), drafts: remaining(current.drafts) });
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
  return transaction(['session', 'marks', 'banks'], 'readwrite', async ({ session, marks, banks }) => {
    const existing = await read(session.get('current'));
    if (existing?.rev !== expected) throw new UpdatedElsewhere();
    const saved = { ...next, id: 'current', rev: newId() };
    session.put(saved);
    let mark;
    if (grade) {
      const [bank, previous] = await Promise.all([read(banks.get(grade.bankId)), read(marks.get(grade.id))]);
      if (!bank?.questions.some((question) => question.id === grade.id)) throw new UpdatedElsewhere();
      mark = previous ?? blankMark(grade.id);
      mark.attempts += 1;
      mark.correct += Number(grade.correct);
      mark.needsReview = !grade.correct;
      mark.lastAt = Date.now();
      marks.put(mark);
    }
    return { session: saved, mark };
  });
}

export function backupData(workspace) {
  return {
    format: 'tixu-backup', version: 1, exportedAt: new Date().toISOString(),
    banks: workspace.banks.map(({ id, title, source, createdAt, questions }) => ({ id, title, source, createdAt, questions })),
    marks: [...workspace.marks.values()]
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
  return transaction(['banks', 'marks'], 'readwrite', async ({ banks, marks }) => {
    const [present, oldMarks] = await Promise.all([read(banks.getAll()), read(marks.getAll())]);
    const bankIds = new Set(present.map((bank) => bank.id));
    const questionIds = new Set(present.flatMap((bank) => bank.questions.map((question) => question.id)));
    const restored = new Map();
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
      marks.put({ id, attempts, correct, favorite: row.favorite === true, needsReview: row.needsReview === true, lastAt: Number(row.lastAt) || 0 });
      importedMarks += 1;
    }
    return { importedBanks, importedMarks };
  });
}

export function stats(questions, marks) {
  const result = { answered: 0, right: 0, attempts: 0, favorites: 0, wrong: 0, ready: 0 };
  for (const question of questions) {
    const entry = marks.get(question.id);
    if (entry?.attempts) result.answered += 1;
    result.right += entry?.correct ?? 0;
    result.attempts += entry?.attempts ?? 0;
    result.favorites += Number(Boolean(entry?.favorite));
    result.wrong += Number(Boolean(entry?.needsReview));
    result.ready += Number(problems(question).length === 0);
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

