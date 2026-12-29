import { drawExam, examPool, examUrl, examScope } from './exam.mjs';
import { optionOrders, reviewQueue } from './study.mjs';
import { autoBackup, localBackup, manageBanks, dismissMistake, sourceFile, slot, setOptionPreference, readPaper, backupData, initialize, load, mergeBackup, newId, removeBank, saveBank, savePlan, saveSession, shuffled, stats, toggleFavorite, UpdatedElsewhere } from './data.mjs';
import { remainingPlan, addDays, dailyWork, dayCount, localDay, planKey, planLink, quota, readyIds, selectedDay } from './plan.mjs';
import { importFile } from './files.mjs';
import { answerSignature, CHOICES, fingerprint, MAX_QUESTIONS, normalizeQuestion, parseText, problems, TYPES } from './parse.mjs';
import { action, bankLink, button, empty, esc, icon, link, tally } from './ui.mjs';
import { examView, backup, bankQuestions, bankView, home, importView, library, mobileHead, navigation, practice, review, schedule } from './views.mjs';

const main = document.querySelector('main');
const rail = document.querySelector('#rail');
const modal = document.querySelector('dialog');
const toast = document.querySelector('#toast');
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('tixu-update') : null;
const state = {
  banks: [], marks: new Map(), session: null, byQuestion: new Map(), bankStats: new Map(), totals: {},
  route: { page: 'home' }, list: { query: '', filter: '', page: 0 }, reviewPage: 0, reviewIndex: null,
  intake: { tab: 'file', paste: '', preview: null, running: false, status: '', errors: [] }
};
let loaded = false;
let busy = false;
let refreshNext = false;
let toastTime;
let abortImport;
let dialogSubmit;
let dialogReturn;

function questionIndex() {
  state.byQuestion = new Map(state.banks.flatMap((bank) => bank.questions.map((question) => [question.id, { question, bank }])));
}

function countStats() {
  const questions = Array.from(state.byQuestion.values(), (entry) => entry.question);
  state.bankStats = new Map(state.banks.map((bank) => [bank.id, stats(bank.questions, state.marks)]));
  state.totals = stats(questions, state.marks);
}

async function refresh() {
  const active = state.session && slot(state.session);
  Object.assign(state, await load());
  if (active && state.sessions.has(active)) state.session = state.sessions.get(active);
  questionIndex();
  countStats();
}

let lastDaily = '';
let backupTimer;
function queueBackup() {
  clearTimeout(backupTimer);
  backupTimer = setTimeout(() => void saveDailyBackup(true),15000);
}

async function saveDailyBackup(force = false) {
  const day = localDay();
  if (!force && lastDaily === day) return queueBackup();
  clearTimeout(backupTimer);
  try {
    await autoBackup();
    lastDaily = day;
    state.backupWarning = false;
  } catch {
    state.backupWarning = true;
    tell('本次自动备份失败，请检查存储空间。',true);
  }
}

function activeBank() {
  return state.banks.find((bank) => bank.id === state.route.id);
}

function restoreFocus(element) {
  if (!element) return;
  if (element.id) {
    document.getElementById(element.id)?.focus({ preventScroll: true });
  } else if (element.dataset.action) {
    Array.from(main.querySelectorAll('[data-action]')).find((item) =>
      item.dataset.action === element.dataset.action && item.dataset.value === element.dataset.value)?.focus({ preventScroll: true });
  }
}

function currentRound() {
  return state.route.page === 'paper' ? state.paper : state.session;
}

function render({ keepFocus = false } = {}) {
  if (!loaded) return;
  const before = keepFocus ? document.activeElement : null;
  const { page } = state.route;
  rail.innerHTML = navigation(page, state.totals.wrong);
  document.querySelector('#mobile-top').innerHTML = mobileHead();
  let view;
  switch (page) {
    case 'library': view = library(state); break;
    case 'bank': view = activeBank() ? bankView(activeBank(), state)
      : empty('books', '这个题库不存在', '可以回到列表查看其他题库。', link('我的题库', '#library', 'books', 'primary')); break;
    case 'mistakes':
    case 'favorites': view = review(state, page); break;
    case 'import': view = importView(state); break;
    case 'exam': view = examView(state); break;
    case 'plan': view = schedule(state); break;
    case 'practice': view = practice(state); break;
    case 'paper':
      view = state.paper && state.exams.some(row => row.id === state.paper.logId && row.archived)
        ? practice({ ...state, session:state.paper })
        : empty('alert', '这次只保留了成绩', '完整试卷已不可用。', link('历次成绩','#exam','calendar','secondary'));
      break;
    case 'backup': view = backup(state); break;
    default: view = home(state);
  }
  main.innerHTML = view;
  main.setAttribute('aria-busy', 'false');
  restoreFocus(before);
}

async function onRoute() {
  const [page, encoded, day] = location.hash.slice(1).split('/');
  if (page === 'content') return;
  let id;
  try { id = decodeURIComponent(encoded ?? ''); } catch { id = ''; }
  if (state.route.page !== page || state.route.id !== id) {
    state.list = { query: '', filter: '', page: 0 };
    state.reviewPage = 0;
    state.reviewIndex = null;
  }
  if (state.route.page !== page || state.route.id !== id) state.calendarOpen = false;
  state.calendarMonth = '';
  const route = { page:page || 'home', id, day };
  state.route = route;
  state.paper = null;
  if (page === 'backup') {
    await refresh();
    if (state.route !== route) return;
  }
  if (page === 'paper' && state.exams.some(row => row.id === id && row.archived)) {
    main.setAttribute('aria-busy','true');
    main.replaceChildren();
    const paper = await readPaper(id).catch(() => null);
    if (state.route !== route) return;
    state.paper = paper;
  }
  state.planPage = 0;
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
}

function go(path) {
  if (location.hash === path) onRoute();
  else location.hash = path;
}

function tell(message, error = false) {
  clearTimeout(toastTime);
  toast.innerHTML = `<div class="toast ${error ? 'error' : ''}">${icon(error ? 'alert' : 'check')}<span>${esc(message)}</span></div>`;
  toastTime = setTimeout(() => { toast.textContent = ''; }, 4200);
}

async function afterExternal() {
  if (busy || modal.open || state.intake.running) {
    refreshNext = true;
    return;
  }
  try {
    await refresh();
    render({ keepFocus: true });
  } catch {
    tell('刷新本地数据失败。', true);
  }
}

channel?.addEventListener('message', afterExternal);
window.addEventListener('hashchange', onRoute);

function publish() {
  channel?.postMessage('updated');
}

let queuedJump = null;

function queueJump(index) {
  const round = currentRound();
  if (!round || !Number.isSafeInteger(index) || index < 0 || index >= round.ids.length) return;
  if (busy) {
    queuedJump = { index, startedAt:round.startedAt };
    return;
  }
  void write(() => jump(index));
}

async function write(run, initiator) {
  if (busy) return;
  busy = true;
  if (initiator) initiator.disabled = true;
  try {
    await run();
  } catch (error) {
    if (error instanceof UpdatedElsewhere) {
      await refresh();
      render();
    }
    tell(error.message || '保存失败，请重试。', true);
  } finally {
    busy = false;
    if (initiator?.isConnected) initiator.disabled = false;
    const pending = queuedJump;
    queuedJump = null;
    if (pending && !modal.open && ['practice','paper'].includes(state.route.page) && currentRound()?.startedAt === pending.startedAt) {
      queueJump(pending.index);
    }
    if (refreshNext && !modal.open) {
      refreshNext = false;
      void afterExternal();
    }
  }
}

function openDialog(title, body, submit, label = '保存', variant = 'primary') {
  if (!modal.open) dialogReturn = document.activeElement;
  dialogSubmit = submit;
  modal.innerHTML = `<form id="dialog-form"><header class="dialog-head"><h2 id="dialog-title">${esc(title)}</h2>
    <button type="button" class="icon-button" aria-label="关闭" ${action('close-dialog')}>${icon('cross')}</button></header>
    <div class="dialog-body">${body}</div><footer class="dialog-footer">
    ${button('取消', 'close-dialog', { variant: 'secondary' })}
    ${submit ? `<button class="btn ${variant}" type="submit">${esc(label)}</button>` : ''}</footer></form>`;
  if (!modal.open) modal.showModal();
  modal.querySelector('input:not([type=hidden]), select, textarea, .dialog-footer button')?.focus();
}

function closeDialog() {
  if (modal.open) modal.close();
}

modal.addEventListener('close', () => {
  if (modal.open) return;
  dialogSubmit = null;
  restoreFocus(dialogReturn);
  if (refreshNext && !busy) {
    refreshNext = false;
    void afterExternal();
  }
});

function download(name, contents, type) {
  if (window.TixuAndroid && typeof window.TixuAndroid.saveText === 'function') {
    window.TixuAndroid.saveText(name, contents, type.split(';', 1)[0]);
    return;
  }
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function updateIntakeStatus(label) {
  state.intake.status = label;
  const node = document.querySelector('#import-status');
  if (node) node.textContent = label;
}

function createPreview(entries) {
  const sources = entries.map(({ questions, ...source }) => ({ ...source, recognized: questions.length }));
  const questions = entries.flatMap((source, sourceIndex) =>
    source.questions.map((question) => ({ ...question, previewSource: sourceIndex, ocr: source.ocr })));
  if (questions.length > MAX_QUESTIONS) throw new Error('本次识别超过 10,000 题，请分批导入。');
  const title = sources.length === 1 ? sources[0].name.replace(/\.[^.]+$/u, '').slice(0, 80) : '新导入的题库';
  state.intake.preview = { questions, sources, title, target: '', page: 0, filter: '', rawSource: sources.findIndex((source) => source.raw) };
}

async function intakeFiles(files) {
  if (!files.length || state.intake.running) return;
  const intake = state.intake;
  const abort = new AbortController();
  abortImport = abort;
  intake.errors = [];
  intake.preview = null;
  intake.running = true;
  intake.status = '准备读取文件…';
  render();
  const sources = [];
  let questionCount = 0;
  try {
    for (const [index, file] of files.entries()) {
      abort.signal.throwIfAborted();
      try {
        const result = await importFile(file, (line) => updateIntakeStatus((files.length > 1 ? '文件 ' + (index + 1) + ' / ' + files.length + ' · ' : '') + line), abort.signal);
        if (questionCount + result.questions.length > MAX_QUESTIONS) throw new Error('本次导入最多 10,000 题，可分批导入。');
        questionCount += result.questions.length;
        sources.push({ name: file.name, file, ...result });
        for (const message of result.warnings ?? []) intake.errors.push(file.name + ' · ' + message);
      } catch (error) {
        abort.signal.throwIfAborted();
        intake.errors.push(file.name + ' · ' + (error.message || '读取失败'));
      }
    }
    if (sources.length) createPreview(sources);
  } catch (error) {
    if (!abort.signal.aborted) intake.errors.push(error.message);
  } finally {
    intake.running = false;
    abortImport = undefined;
    if (state.route.page === 'import') render();
    if (refreshNext) {
      refreshNext = false;
      void afterExternal();
    }
  }
}

async function commitImport(form) {
  const preview = state.intake.preview;
  if (!preview?.questions.length) return;
  const destination = String(form.get('target') || '');
  const existing = destination ? state.banks.find((bank) => bank.id === destination) : undefined;
  if (destination && !existing) throw new UpdatedElsewhere();
  const title = existing?.title || String(form.get('title')).trim();
  if (!title) throw new Error('请输入题库名称。');
  const bank = existing ?? { id: newId(), title, source: preview.sources.length === 1 ? preview.sources[0].name : '批量导入', createdAt: Date.now(), questions: [] };
  const known = new Map(bank.questions.map((q) => [fingerprint(q), q]));
  const additions = [];
  let repeated = 0;
  let conflicting = 0;
  for (const { ocr, previewSource, ...item } of preview.questions) {
    const key = fingerprint(item);
    const previous = known.get(key);
    if (previous) {
      repeated += 1;
      if (previous.type !== item.type || answerSignature(previous) !== answerSignature(item)) conflicting += 1;
      continue;
    }
    const question = { ...item, id: newId() };
    additions.push(question);
    known.set(key, question);
  }
  if (additions.length) {
    await saveBank({ ...bank, questions: [...bank.questions, ...additions] }, bank.rev, preview.sources.map(row => row.file).filter(Boolean));
    await saveDailyBackup(true);
    state.intake.preview = null;
    state.intake.errors = [];
    state.intake.paste = '';
    await refresh();
    publish();
    go(bankLink(bank.id));
  }
  tell((additions.length ? '已入库 ' + tally(additions.length) + ' 题' : '没有新增题目') +
    (repeated ? ' · 跳过重复 ' + tally(repeated) + ' 题' : '') +
    (conflicting ? '（' + tally(conflicting) + ' 题的题型或答案有差异，保留已有题）' : ''));
}

function questionDialog(question, save, status = '编辑题目') {
  const types = Object.entries(TYPES).map(([key, label]) =>
    `<option value="${key}" ${question.type === key ? 'selected' : ''}>${label}</option>`).join('');
  const buildOptions = () => [...CHOICES].map((key) => {
    const option = question.options.find((item) => item.key === key);
    return `<label class="option-input" data-option-key="${key}" ${question.type === 'judge' && !'AB'.includes(key) && !option ? 'hidden' : ''}><span>${key}</span><input name="option-${key}" value="${esc(option?.text)}" placeholder="选项 ${key}"></label>`;
  }).join('');
  const fields = `<div class="edit-grid"><label>题型<select name="type" id="edit-type">${types}</select></label>
    <label>章节<input name="topic" value="${esc(question.topic)}"></label></div>
    <label>题干<textarea name="stem" rows="3" required>${esc(question.stem)}</textarea></label>
    <fieldset id="edit-options" class="edit-options"><legend>选项</legend>${buildOptions()}</fieldset>
    <label>正确答案<input name="answer" value="${esc(question.answer.join('') || (question.answerIssue ? '' : question.answerNote))}" placeholder="如 A 或 AC；判断题可填正确、错误"></label>
    <label>解析<textarea name="explanation" rows="2">${esc(question.explanation)}</textarea></label>
    ${problems(question).length && question.stem ? `<p class="notice">${esc(problems(question).join('、'))}${question.answerIssue && question.answerNote ? ' · 原文答案 ' + esc(question.answerNote) : ''}</p>` : ''}`;
  openDialog(status, fields, async (form) => {
    const entry = normalizeQuestion({
      ...question, stem: form.get('stem'), type: form.get('type'), topic: form.get('topic'),
      options: Array.from(CHOICES, (key) => ({ key, text: form.get('option-' + key) })),
      answer: form.get('answer'), answerNote: '', answerIssue: undefined, explanation: form.get('explanation')
    });
    await save(entry);
    closeDialog();
    render({ keepFocus: true });
  });
}

function editQuestion(id) {
  const entry = state.byQuestion.get(id);
  if (!entry) return;
  const { question, bank } = entry;
  questionDialog(question, async (next) => {
    await saveBank({ ...bank, questions: bank.questions.map((q) => q.id === id ? { ...next, id } : q) }, bank.rev);
    await saveDailyBackup(true);
    await refresh();
    publish();
    tell(problems(next).length ? '已保存，题目仍待校对。' : '题目已保存。');
  });
}

function addQuestion(bank) {
  if (!bank) return;
  questionDialog(normalizeQuestion({ type: 'single' }), async (question) => {
    await saveBank({ ...bank, questions: [...bank.questions, { ...question, id: newId() }] }, bank.rev);
    await saveDailyBackup(true);
    await refresh();
    publish();
    tell(problems(question).length ? '已添加，题目仍待校对。' : '已添加题目。');
  }, '新增题目');
}

function shareOptions(bank) {
  if (!bank) return;
  openDialog('分享与原件', `<p class="share-name">${esc(bank.title)}</p><div class="dialog-tools">
    ${button('分享文本 TXT','share-text',{value:bank.id,variant:'secondary'})}
    ${button('分享题库 JSON','share-bank',{value:bank.id,variant:'secondary'})}
    ${(bank.files ?? []).map(file => '<div class="file-line"><span>'+esc(file.name)+'</span>'+
      button('保存原件','save-source',{value:file.id,variant:'secondary'})+
      button('分享原件','share-source',{value:file.id,variant:'secondary'})+'</div>').join('')}
    </div>`,null);
}

function bankPicker(trash) {
  const banks = trash ? state.trash : state.banks;
  if (!banks.length) {
    openDialog('回收站','<p>回收站为空。</p>',null);
    return;
  }
  const choices = banks.map(bank =>
    '<label><input type="checkbox" name="selected" value="'+esc(bank.id)+'"><span>'+
    esc(bank.title)+'<small>'+tally(bank.questions.length)+' 题'+
    (trash ? ' · '+localDay(new Date(bank.trashedAt))+' 移入' : '')+'</small></span></label>'
  ).join('');
  const options = trash
    ? '<option value="restore">恢复题库</option><option value="purge">永久删除</option>'
    : '<option value="backup">备份所选题库</option><option value="trash">移入回收站</option>';
  openDialog(trash ? '回收站' : '批量管理',
    '<div class="bank-picker"><label><input type="checkbox" id="select-banks">全选</label>'+choices+'</div>'+
    '<label>批量操作<select name="operation">'+options+'</select></label>',async form => {
      const ids = new Set(form.getAll('selected'));
      const selected = banks.filter(bank => ids.has(bank.id));
      if (!selected.length) return tell('请至少选择一个题库。',true);
      const operation = form.get('operation');
      if (operation === 'backup') {
        const data = await backupData(state,ids);
        download('题序所选题库-'+localDay()+'.json',JSON.stringify(data),'application/json');
        closeDialog();
      } else if (operation === 'restore') {
        await applyBankAction(selected,operation);
      } else {
        confirmBankAction(selected,operation);
      }
    },'继续');
}

function confirmBankAction(selected,operation) {
  const label = operation === 'purge' ? '永久删除' : '移入回收站';
  const subject = selected.length === 1 ? '「'+esc(selected[0].title)+'」' : selected.length+' 个题库';
  const note = operation === 'purge'
    ? '题库、原件和相关学习记录将从回收站永久删除。已有备份仍可单独管理。'
    : '可从回收站恢复原件与学习记录。涉及这些题目的进行中试卷将结束。';
  openDialog(label+'？','<p>'+subject+'</p><p>'+note+'</p>',
    () => applyBankAction(selected,operation),label,'danger');
}

async function applyBankAction(selected,operation) {
  if (selected.length === 1 && operation === 'trash') await removeBank(selected[0]);
  else await manageBanks(selected,operation);
  await refresh();
  publish();
  closeDialog();
  go('#library');
  const label = {trash:'已移入回收站',restore:'已恢复',purge:'已永久删除'}[operation];
  tell(label+' · '+selected.length+' 个题库');
}

function restoreDialog(contents,name) {
  if (contents?.format !== 'tixu-backup' || contents.version !== 1 ||
      !Array.isArray(contents.banks) || !Array.isArray(contents.marks)) {
    throw new Error('请选择题序导出的备份 JSON。');
  }
  const choices = [
    ['merge','合并','补齐新题，保留本机题目内容，合并收藏和较新的练习进度。'],
    ['newer','保留较新记录','按修改时间选择题库内容、学习记录和计划。'],
    ['overwrite','覆盖同一题库','用备份替换对应题库的题目、练习进度和计划。其他题库保留。']
  ];
  const options = choices.map(([key,title,description]) =>
    '<label><input name="mode" type="radio" value="'+key+'" '+(key === 'merge' ? 'checked' : '')+
    '><span>'+title+'<small>'+description+'</small></span></label>').join('');
  openDialog('恢复备份','<p>'+esc(name)+' · '+contents.banks.length+' 个题库</p>'+
    '<div class="bank-picker">'+options+'</div><p>恢复前自动备份当前题库和学习记录。</p>',async form => {
      const result = await mergeBackup(contents,form.get('mode'));
      await refresh();
      publish();
      closeDialog();
      render();
      tell('恢复完成 · 新增 '+result.addedQuestions+' 题，写入 '+result.importedMarks+' 条学习记录。');
    },'确认恢复');
}

function manageBank(bank) {
  if (!bank) return;
  openDialog('题库管理', `<label>题库名称<input name="title" maxlength="80" required value="${esc(bank.title)}"></label>
    <div class="dialog-tools">
    ${button('删除题库', 'delete-bank-confirm', { value: bank.id, glyph: 'trash', variant: 'danger-text' })}</div>`, async (form) => {
    const title = String(form.get('title')).trim();
    if (!title) throw new Error('题库名称不能为空。');
    await saveBank({ ...bank, title }, bank.rev);
    await refresh();
    closeDialog();
    publish();
    render();
    tell('题库名称已保存。');
  });
}

function configure(bank) {
  if (!bank) return;
  const ready = bank.questions.filter((question) => !problems(question).length);
  const topics = [...new Set(ready.map((question) => question.topic).filter(Boolean))];
  openDialog('练习设置', `<div class="edit-grid"><label>练习顺序<select name="mode"><option value="sequence">顺序练习</option><option value="shuffle">随机练习</option></select></label>
      <label>题目数量<select name="count"><option value="all">全部</option><option value="10">10 题</option><option value="20">20 题</option><option value="50">50 题</option></select></label></div>
    <div class="edit-grid"><label>题型<select name="type"><option value="">全部题型</option>
      ${Object.entries(TYPES).map(([key, title]) => `<option value="${key}">${title}</option>`).join('')}</select></label>
      <label>章节<select name="topic"><option value="">全部章节</option>${topics.map((topic) => `<option>${esc(topic)}</option>`).join('')}</select></label></div>`,
  async (form) => {
    const mode = form.get('mode');
    const matches = ready.filter((q) => (!form.get('type') || q.type === form.get('type')) && (!form.get('topic') || q.topic === form.get('topic')));
    const ordered = mode === 'shuffle' ? shuffled(matches) : matches;
    const count = form.get('count') === 'all' ? ordered.length : Number(form.get('count'));
    await startRound(ordered.slice(0, count).map((q) => q.id), { mode, bankId: bank.id, title: bank.title });
  }, '开始练习');
}

async function startRound(ids, options, confirmed = false) {
  if (!ids.length) throw new Error('这个范围没有可练习的题目。');
  const previous = state.sessions.get(slot(options));
  if (options.mode === 'exam' && previous && !previous.finishedAt) {
    await persistSession(previous);
    go('#practice');
    return;
  }
  if (!confirmed && previous && !previous.finishedAt && (!options.epoch || previous.epoch === options.epoch)) {
    if (options.index !== undefined && (previous.planUrl || previous.bankId === options.bankId)) {
      // Keep submitted answers and drafts when opening another question from the list.
      const merged = [...new Set([...previous.ids, ...ids])];
      const updated = { ...previous, ids:merged, index:merged.indexOf(ids[options.index]) };
      if (previous.orders) updated.orders = optionOrders(merged,state.byQuestion,shuffled,previous.orders);
      if (options.planUrl) Object.assign(updated,{planUrl:options.planUrl,title:options.title});
      await persistSession(updated);
      go('#practice');
      requestAnimationFrame(focusQuestion);
      return;
    }
    openDialog('开始新练习？', `<p>还在进行的「${esc(previous.title)}」会结束。已提交的答案仍计入学习记录。</p>
      ${button('继续原进度', 'resume-mode', { value:slot(options),variant:'secondary' })}`,
    () => startRound(ids, options, true), '开始新练习');
    return;
  }
  const session = { ...options, ids, index: options.index ?? 0, drafts: {}, results: {}, startedAt: Date.now(), finishedAt: null };
  if (state.shuffleOptions) session.orders = optionOrders(ids,state.byQuestion,shuffled);
  await persistSession(session);
  closeDialog();
  state.reviewIndex = null;
  go('#practice');
  requestAnimationFrame(focusQuestion);
}

async function persistSession(session, grade) {
  const previous = state.sessions.get(slot(session));
  const result = await saveSession({ ...session, id: previous?.id }, session.rev ?? previous?.rev, grade);
  state.session = result.session;
  state.sessions.set(slot(session), result.session);
  if (result.plan) state.plans.set(result.plan.id, result.plan);
  if (result.activity) {
    state.days = state.days.filter(row => row.id !== result.activity.id);
    state.days.push(result.activity);
  }
  if (result.session.finishedAt && !previous?.finishedAt) await saveDailyBackup(true);
  else if (grade) await saveDailyBackup();
  if (result.record) {
    await refresh();
  }
  if (result.mark) {
    state.marks.set(result.mark.id, result.mark);
    countStats();
  }
  publish();
}

async function choose(key) {
  const session = state.session;
  const id = session?.ids[session.index];
  const q = session?.cards?.[session.index]?.question ?? state.byQuestion.get(id)?.question;
  if (!q?.options.some((option) => option.key === key) || session.finishedAt || session.results[id]) return;
  if (session.mode !== 'exam' && q.type !== 'multiple') return submitAnswer([key]);
  const previous = session.drafts[id] || [];
  const selection = session.mode === 'exam' && q.type !== 'multiple' ? [key]
    : previous.includes(key) ? previous.filter((choice) => choice !== key) : [...previous, key];
  await persistSession({ ...session, drafts: { ...session.drafts, [id]: selection } });
  for (const option of main.querySelectorAll('.option')) {
    const selected = selection.includes(option.dataset.value);
    option.classList.toggle('picked', selected);
    option.setAttribute('aria-pressed', String(selected));
  }
  if (session.mode === 'exam') {
    const dst = main.querySelector('.jump[aria-current]');
    const filled = selection.length > 0;
    dst?.classList.toggle('draft',filled);
    dst?.setAttribute('aria-label', '第 ' + (session.index+1) + ' 题，' + (filled ? '已选' : '未答'));
    const done = Object.values(state.session.drafts).filter(row => row.length).length;
    main.querySelector('.answer-head span').textContent = '已答 ' + done + ' / 20';
    main.querySelector('.answer-panel progress').value = done;
    return;
  }
  const submit = main.querySelector('#main-practice-action');
  if (submit) submit.disabled = !selection.length || Boolean(problems(q).length);
}

async function submitAnswer(selection) {
  const session = state.session;
  if (session?.mode === 'exam') return;
  const id = session?.ids[session.index];
  const { question, bank } = state.byQuestion.get(id) ?? {};
  if (!question || session.finishedAt || session.results[id]) return;
  const answer = [...question.answer].sort();
  const chosen = [...(selection ?? session.drafts[id] ?? [])].sort();
  if (!chosen.length || problems(question).length) return;
  const correct = answer.join('') === chosen.join('');
  const drafts = { ...session.drafts };
  delete drafts[id];
  await persistSession({ ...session, drafts, results: { ...session.results, [id]: { chosen, answer, correct } } }, { id, bankId: bank.id, bankRev:bank.rev, correct });
  render();
  document.querySelector('#main-practice-action')?.focus({ preventScroll: true });
  main.querySelector('#answer-feedback .feedback p')?.scrollIntoView({ block: 'nearest' });
}

async function jump(index) {
  const session = currentRound();
  if (!session || !Number.isInteger(index) || index < 0 || index >= session.ids.length) return;
  if (session.finishedAt) {
    state.reviewIndex = index;
  } else if (index !== session.index) {
    await persistSession({ ...session, index });
  }
  render();
  focusQuestion();
}

function focusQuestion() {
  const heading = document.querySelector('#question-title');
  heading?.focus({ preventScroll: true });
  const card = document.querySelector('#question-card');
  if (card) card.scrollIntoView({ block: 'start', behavior: 'instant' });
  const current = document.querySelector('.answer-grid [aria-current]');
  if (current) {
    const grid = current.parentElement;
    grid.scrollTop = current.offsetTop - (grid.clientHeight - current.offsetHeight) / 2;
  }
}

function confirmFinish() {
  if (state.session?.mode === 'exam') {
    if (state.session.finishedAt) return;
    const pending = state.session.ids.filter(id => !state.session.drafts[id]?.length);
    const body = pending.length ? '还有 '+pending.length+' 题未答，按 0 分计。' : '20 题均已作答。';
    openDialog('确认交卷？','<p>'+body+'交卷后统一评分，成绩将计入本题库的模考记录。</p>'+
      (pending.length ? button('去第一道未答题','exam-pending',{variant:'secondary'}) : ''),
      finishRound, '确认交卷');
    return;
  }
  const session = state.session;
  if (!session || session.finishedAt) return;
  const missing = session.ids.length - Object.keys(session.results).length;
  if (!missing) return finishRound();
  openDialog('结束这一轮？', `<p>还有 ${tally(missing)} 题未作答。结束后可查看本轮结果。</p>`, finishRound, '结束练习');
}

async function finishRound() {
  const session = state.session;
  if (!session || session.finishedAt) return;
  await persistSession({ ...session, finishedAt: Date.now() });
  closeDialog();
  render();
  window.scrollTo(0, 0);
  main.focus({ preventScroll: true });
  if (session.planUrl) {
    await rebalance(session.bankId || '', true);
  }
}

function planSetup() {
  const bankId = state.route.id || '';
  const plan = state.plans.get(planKey(bankId));
  const ids = readyIds(state, bankId);
  if (!ids.length) throw new Error('请先导入或校对题目。');
  const start = plan?.start ?? localDay();
  const end = plan?.end ?? addDays(start, Math.min(7, ids.length) - 1);
  openDialog(plan ? '调整学习计划' : '设置学习计划',
    '<p>' + esc(activeBank()?.title ?? '全部题库') + ' · ' + tally(ids.length) + ' 题可练习</p>' +
    '<div class="plan-fields"><label>开始日期<input name="start" type="date" required max="9999-12-31" value="' + start + '"></label>' +
    '<label>完成日期<input name="end" type="date" required max="9999-12-31" value="' + end + '"></label>' +
    '<label>练习天数<input name="days" type="number" min="1" step="1" inputmode="numeric" required value="' + dayCount(start, end) + '"></label></div>' +
    '<p class="plan-preview" aria-live="polite">' + quota(ids.length, dayCount(start, end)) + '</p>' +
    (plan ? '<p class="muted">按当前可练习的题目重新分配，保留已刷进度。</p>' : ''),
  async (form) => {
    const start = form.get('start');
    const end = form.get('end');
    if (!dayCount(start, end) || dayCount(start, end) !== Number(form.get('days'))) throw new Error('请检查起止日期和练习天数。');
    const ready = new Set(ids);
    const done = plan?.done.filter(id => ready.has(id)) ?? [];
    const history = Object.fromEntries(Object.entries(plan?.history ?? {}).filter(([id]) => ready.has(id)));
    await savePlan(bankId, { start, end, ids, done, history, auto:plan?.auto }, plan?.rev);
    queueBackup();
    await updatePlanView(bankId);
    await rebalance(bankId, true, true);
  }, '保存计划');
  const form = modal.querySelector('form');
  const { start: first, end: last, days } = form.elements;
  form.addEventListener('input', ({ target }) => {
    if (target === days) last.value = addDays(first.value, days.valueAsNumber - 1);
    const count = dayCount(first.value, last.value);
    if (target !== days) days.value = count || '';
    form.querySelector('.plan-preview').textContent = quota(ids.length, count) || '请选择有效的起止日期，含首尾两天。';
  });
}

async function updatePlanView(bankId) {
  await refresh();
  publish();
  closeDialog();
  go(planLink(bankId));
}

function clearPlan() {
  const plan = state.plans.get(planKey(state.route.id));
  if (!plan) return;
  openDialog('移除学习计划？', '<p>将清除这份日期安排。题库和做题记录会保留。</p>', async () => {
    await savePlan(plan.bankId, null, plan.rev);
    await updatePlanView(plan.bankId);
  }, '移除计划', 'danger');
}

async function rebalance(bankId, prompt = false, force = false) {
  const plan = state.plans.get(planKey(bankId));
  if (!plan) return;
  const left = remainingPlan(plan,state);
  const today = localDay();
  const save = async (schedule) => {
    await savePlan(bankId, schedule, plan.rev);
    await refresh();
    publish();
    closeDialog();
    if (schedule.restart) go(planLink(bankId));
    else render();
  };
  const restart = () => save({
    start:today, end:addDays(today,dayCount(plan.start,plan.end)-1),
    ids:readyIds(state,bankId), done:[], restart:true, auto:false, history:{}
  });
  if (!left.ids.length) {
    if (plan.auto && plan.end < today && readyIds(state,bankId).length) await restart();
    else if (prompt && (!plan.auto || force)) openDialog('本轮已刷完，开启新一轮？','<p>从今天起按原计划天数重新安排。错题与收藏继续保留。</p>',restart,'开始下一轮');
    return;
  }
  const history = {...plan.history};
  const schedule = {...plan, history, ids:left.ids, anchor:left.start, end:left.end};
  if (!force && plan.decisionDay === today && left.ids.length < 5 * left.days) {
    if (left.ids.length !== plan.ids.length || plan.anchor !== left.start) await save(schedule);
    return;
  }
  if (left.ids.length < 5 * left.days && (prompt || plan.anchor !== left.start)) {
    const suggested = addDays(left.start, Math.max(1,Math.floor(left.ids.length / 5))-1);
    openDialog('平均每天不足 5 题', '<p>还剩 '+left.ids.length+' 题，剩余 '+left.days+' 天。可以提前截止，或保留原日期。</p>'+
      '<label>截止日期<input type="date" required name="deadline" min="'+left.start+'" value="'+suggested+'"></label>'+
      '<label><input type="checkbox" name="again" '+(plan.auto?'checked':'')+'> 截止后自动开启新一轮</label>'+
      button('保留日期','keep-end',{value:left.end,variant:'secondary'}),
      form => save({...schedule,end:form.get('deadline'),auto:form.has('again'),decisionDay:today}),'保存安排');
  } else if (plan.anchor !== left.start || prompt || left.ids.length !== plan.ids.length) await save(schedule);
}

async function advancePlan(bankId = state.session.bankId ?? '') {
  const plan = state.plans.get(planKey(bankId));
  if (!plan) return go(planLink(bankId));
  const left = remainingPlan(plan,state);
  if (!left.ids.length) return go(planLink(bankId));
  const count = Math.ceil(left.ids.length / left.days);
  await startRound(left.ids.slice(0,count), {mode:'sequence',bankId,epoch:plan.createdAt,
    title:'日程刷题 · 提前练习',planUrl:planLink(bankId,left.start)});
}

async function dailyRound(order, targetId) {
  const bankId = state.route.id || '';
  const plan = state.plans.get(planKey(bankId));
  if (!plan) return;
  if (plan.start <= localDay() && plan.anchor !== localDay() && remainingPlan(plan,state).ids.length) {
    await rebalance(bankId);
    if (modal.open) return;
    return go(planLink(bankId));
  }
  const index = selectedDay(plan, state.route.day || localDay());
  const date = addDays(plan.start, index);
  const work = dailyWork(plan, index, state);
  const ids = order === 'pending' ? work.pending : order === 'shuffle' ? shuffled(work.ids) : work.ids;
  if (targetId && !ids.includes(targetId)) throw new Error('日程已更新，请重新选题。');
  const offset = targetId ? ids.indexOf(targetId) : undefined;
  await startRound(ids, { index:offset, epoch:plan.createdAt, mode: order === 'shuffle' ? 'shuffle' : 'sequence', bankId: bankId || undefined,
    title: (activeBank()?.title ?? '全部题库') + ' · ' + date.slice(5) + ' 练习', planUrl: planLink(bankId, date) });
}

async function presentBackup() {
  const date = new Date().toLocaleDateString('sv-SE');
  download('题序备份-' + date + '.json', JSON.stringify(await backupData(state)), 'application/json');
}

async function sendFile(file, share) {
  if (window.TixuAndroid?.writeFile) {
    if (file.size > 40 * 1024 * 1024) throw new Error('文件超过 40 MB，请分批导出题库。');
    const reader = new FileReader();
    const data = await new Promise((resolve,reject) => {
      reader.onload = () => resolve(reader.result.split(',')[1]);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    window.TixuAndroid.writeFile(file.name, data, share);
    return;
  }
  if (share && navigator.canShare?.({files:[file]})) {
    try { await navigator.share({files:[file]}); }
    catch (e) { if (e.name !== 'AbortError') throw e; }
    return;
  }
  if (share && window.chrome?.webview) {
    tell('保存后，可选择复制文件并粘贴到聊天窗口。');
  } else if (share) tell('保存后可将文件拖入聊天窗口。');
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = share && window.chrome?.webview ? 'TiXu-Share-' + file.name : file.name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function originalFile(id, share) {
  const file = await sourceFile(id);
  if (!file) throw new Error('找不到这份原文件。');
  await sendFile(file,share);
}

function copyAnswerText(id) {
  const bank = state.banks.find(row => row.id === id);
  if (!bank) throw new UpdatedElsewhere();
  const text = bank.questions.map((q,i) =>
    [String(i+1)+'. '+q.stem,...q.options.map(o => o.key+'. '+o.text),'答案 '+q.answer.join('、'),q.explanation].filter(Boolean).join('\n')
  ).join('\n\n');
  return sendFile(new File([text], '题库.txt', {type:'text/plain'}), true);
}

async function beginExam(bankId) {
  const bank = state.banks.find(item => item.id === bankId);
  if (bankId && !bank) throw new UpdatedElsewhere();
  const ids = drawExam(examPool(state.banks,state.exams,bankId),shuffled);
  const cards = ids.map(id => {
    const {bank,question} = state.byQuestion.get(id);
    return {bank:{id:bank.id,title:bank.title},question};
  });
  await startRound(ids, { mode:'exam', bankId, title:bank?.title ?? '全部题库', cards });
}

const actions = {
  'exam-center': bankId => go(examUrl(bankId)),
  'begin-exam': beginExam,
  'exam-pending': () => {
    closeDialog();
    return jump(state.session.ids.findIndex(id => !state.session.drafts[id]?.length));
  },
  'toggle-options': async () => {
    const enabled = !state.shuffleOptions;
    await setOptionPreference(enabled);
    state.shuffleOptions = enabled;
    render({keepFocus:true});
    publish();
    tell(enabled ? '新一轮将打乱选项，判断题和依赖顺序的题目保留原序。' : '新一轮将按原序显示选项。');
  },
  'practice-from': async id => {
    const bank = activeBank();
    if (!bank) return;
    const ids = readyIds(state, bank.id);
    const index = ids.indexOf(id);
    if (index < 0) throw new Error('请先校对这道题。');
    await startRound(ids, { index, mode:'sequence', bankId:bank.id, title:bank.title });
  },
  'show-grid': () => {
    const target = document.querySelector('.answer-grid [aria-current]');
    if (target) {
      target.scrollIntoView({block:'center',behavior:'instant'});
      target.focus({preventScroll:true});
    }
  },
  'show-summary': () => {
    state.reviewIndex = null;
    render();
    window.scrollTo(0, 0);
    main.focus({ preventScroll:true });
  },
  'share-options': id => shareOptions(state.banks.find(row=>row.id === id)),
  'share-text': copyAnswerText,
  'share-source': id => originalFile(id,true),
  'save-source': id => originalFile(id,false),
  'share-bank': id => {
    const bank = state.banks.find(row => row.id === id);
    if (!bank) throw new UpdatedElsewhere();
    const text = JSON.stringify({title:bank.title,questions:bank.questions},null,2);
    return sendFile(new File([text],bank.title.replace(/[\/:*?"<>|]/gu,'-')+'.json',{type:'application/json'}),true);
  },
  'open-plan': async id => {
    go(planLink(id));
    await rebalance(id);
  },
  'rebalance-plan': () => rebalance(state.route.id || '',true,true),
  'keep-end': date => { modal.querySelector('[name=deadline]').value=date; },
  'advance-plan': () => advancePlan(),
  'ahead-now': id => advancePlan(id),
  'resume-mode': async key => {
    const row = state.sessions.get(key);
    if (!row) throw new UpdatedElsewhere();
    await persistSession(row);
    state.reviewIndex = null;
    closeDialog();
    go('#practice');
    requestAnimationFrame(focusQuestion);
  },
  'sequence-all': () => startRound(readyIds(state,''),{mode:'sequence',title:'全部题库'}),
  'set-plan': planSetup,
  'clear-plan': clearPlan,
  'plan-practice': order => dailyRound(order),
  'day-target': id => dailyRound('sequence',id),
  'calendar-month': month => {
    state.calendarMonth = month;
    state.calendarOpen = true;
    render({keepFocus:true});
  },
  'plan-page': (value) => { state.planPage = Number(value); render({ keepFocus: true }); },
  'shuffle-now': async (bankId) => {
    const bank = state.banks.find((item) => item.id === bankId);
    if (bankId && !bank) throw new UpdatedElsewhere();
    await startRound(shuffled(readyIds(state, bankId)), { mode: 'shuffle', bankId: bank?.id, title: bank?.title ?? '全部题库' });
  },
  'close-dialog': () => closeDialog(),
  'intake-tab': (value) => { if (!state.intake.running) { state.intake.tab = value; render({ keepFocus: true }); } },
  'choose-files': () => document.querySelector('#file-input')?.click(),
  'cancel-import': () => abortImport?.abort(),
  'reset-intake': () => { state.intake.preview = null; state.intake.errors = []; render(); },
  'preview-page': (value) => { state.intake.preview.page = Number(value); render({ keepFocus: true }); },
  'bank-page': (value) => { state.list.page = Number(value); render({ keepFocus: true }); },
  'review-page': (value) => { state.reviewPage = Number(value); render({ keepFocus: true }); },
  'remove-preview': (value) => { state.intake.preview.questions.splice(Number(value), 1); render({ keepFocus: true }); },
  'edit-preview': (value) => {
    const question = state.intake.preview.questions[value];
    if (question) questionDialog(question, (next) => {
      state.intake.preview.questions[value] = { ...next, ocr: question.ocr, previewSource: question.previewSource };
    }, '校对题目');
  },
  template: () => download('题序导入模板.csv', '\uFEFF题干,A,B,C,D,答案,题型,章节,解析\r\n"下面哪项属于可再生能源？",太阳能,煤炭,石油,天然气,A,单选,能源基础,太阳能是可再生能源。\r\n', 'text/csv;charset=utf-8'),
  'edit-question': (value) => editQuestion(value),
  'new-question': (value) => addQuestion(state.banks.find((bank) => bank.id === value)),
  'bank-menu': (value) => manageBank(state.banks.find((bank) => bank.id === value)),
  'export-bank': (value) => {
    const bank = state.banks.find((item) => item.id === value);
    if (bank) download(bank.title.replace(/[\\/:*?"<>|]/gu, '-') + '.json',
      JSON.stringify({ title: bank.title, questions: bank.questions }, null, 2), 'application/json');
  },
  'delete-bank-confirm': id => {
    const bank = state.banks.find(item => item.id === id);
    if (!bank) throw new UpdatedElsewhere();
    confirmBankAction([bank],'trash');
  },
  'batch-banks': () => bankPicker(false),
  'open-trash': () => bankPicker(true),
  'dismiss-mistake': async id => {
    const previous = state.marks.get(id);
    const mark = await dismissMistake(id,previous?.lastAt);
    queueBackup();
    state.marks.set(id,mark);
    countStats();
    render();
    publish();
    tell('已移出错题本，历史记录保留。');
  },
  'restore-local': async id => restoreDialog(await localBackup(id),'本机备份'),
  'export-local': async id => {
    const data = await localBackup(id);
    download('题序备份-'+data.exportedAt.slice(0,10)+'.json',JSON.stringify(data),'application/json');
  },
  'delete-local': id => openDialog('删除这份本机备份？','<p>删除后无法恢复这份备份。</p>',async () => {
    await localBackup(id,true);
    await refresh();
    closeDialog();
    publish();
    render();
  },'确认删除','danger'),
  favorite: async (id) => {
    const bankId = state.byQuestion.get(id)?.bank.id;
    if (!bankId) return;
    const mark = await toggleFavorite(id, bankId);
    queueBackup();
    state.marks.set(id, mark);
    countStats();
    publish();
    render({ keepFocus: true });
    tell(mark.favorite ? '已收藏' : '已取消收藏');
  },
  configure: (id) => configure(state.banks.find((bank) => bank.id === id)),
  'start-default': async (id) => {
    const bank = state.banks.find((item) => item.id === id);
    if (!bank) return;
    await startRound(bank.questions.filter((q) => !problems(q).length).map((q) => q.id), { mode: 'sequence', bankId: id, title: bank.title });
  },
  'review-start': async (kind) => {
    const isWrong = kind !== 'favorites';
    const today = localDay();
    const picked = reviewQueue(state,isWrong).filter(item => item.ready && (kind !== 'due' || item.due <= today));
    await startRound(picked.map(({ question }) => question.id), { mode:isWrong ? 'mistakes' : 'favorites', title:isWrong ? '错题重练' : '收藏练习' });
  },
  'retry-round': async () => {
    const { ids, mode, bankId, title, planUrl } = state.session;
    const ready = ids.filter((id) => state.byQuestion.has(id) && !problems(state.byQuestion.get(id).question).length);
    await startRound(mode === 'shuffle' ? shuffled(ready) : ready, { mode, bankId, title, planUrl, epoch:state.session.epoch });
  },
  'round-mistakes': async () => {
    const { ids, results, bankId, planUrl } = state.session;
    await startRound(ids.filter((id) => results[id] && !results[id].correct && state.byQuestion.has(id)), { mode: 'mistakes', bankId, title: '本轮错题' });
  },
  choose,
  'submit-answer': () => submitAnswer(),
  previous: () => jump((state.reviewIndex ?? currentRound().index) - 1),
  next: () => currentRound().finishedAt ? jump(state.reviewIndex + 1) : state.session.index + 1 === state.session.ids.length ? confirmFinish() : jump(state.session.index + 1),
  'finish-confirm': confirmFinish,
  'export-backup': presentBackup,
  'read-backup': () => document.querySelector('#backup-file')?.click()
};

document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-action]');
  if (trigger?.dataset.action === 'jump' && !trigger.disabled) {
    queueJump(Number(trigger.dataset.value));
    return;
  }
  if (trigger && !trigger.disabled && !busy) {
    const handler = actions[trigger.dataset.action];
    if (handler) {
      const actionName = trigger.dataset.action;
      const useLock = !['choose-files', 'read-backup', 'close-dialog', 'cancel-import'].includes(actionName);
      if (useLock) void write(() => handler(trigger.dataset.value), ['choose', 'submit-answer'].includes(actionName) ? trigger : undefined);
      else handler(trigger.dataset.value);
    }
  }
});

document.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const submitter = event.submitter;
  switch (event.target.id) {
    case 'locate-number':
      queueJump(Number(form.get('number')) - 1);
      break;
    case 'dialog-form':
      if (dialogSubmit) void write(() => dialogSubmit(form), submitter);
      break;
    case 'paste-form':
      void write(() => {
        const raw = String(form.get('pasted') || '').trim();
        if (!raw) throw new Error('请先粘贴题目和答案。');
        state.intake.errors = [];
        const name = '粘贴的题目';
        const skipped = new Set();
        createPreview([{ name, raw, skipped, questions: parseText(raw, name, skipped) }]);
        render();
      }, submitter);
      break;
    case 'raw-form':
      void write(() => {
        const stage = state.intake.preview;
        const raw = String(form.get('extracted') || '');
        const index = stage.rawSource;
        const source = stage.sources[index];
        const skipped = new Set();
        const questions = stage.questions.filter((question) => question.previewSource !== index);
        const parsed = parseText(raw, source.name, skipped);
        for (const question of parsed) questions.push({ ...question, previewSource: index, ocr: source.ocr });
        if (questions.length > MAX_QUESTIONS) throw new Error('识别结果超过 10,000 题，请分批导入。');
        questions.sort((a, b) => a.previewSource - b.previewSource);
        Object.assign(source, { raw, skipped, recognized: parsed.length, rawDraft: undefined });
        Object.assign(stage, { questions, page: 0, filter: '' });
        if (!raw) stage.rawSource = stage.sources.findIndex((item) => item.raw);
        render();
      }, submitter);
      break;
    case 'import-save':
      void write(() => commitImport(form), submitter);
      break;
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'bank-search') {
    state.list.query = event.target.value;
    state.list.page = 0;
    document.querySelector('#bank-questions').innerHTML = bankQuestions(activeBank(), state);
  }
  if (event.target.id === 'pasted') state.intake.paste = event.target.value;
  if (event.target.id === 'intake-name') state.intake.preview.title = event.target.value;
  if (event.target.id === 'extracted') {
    const preview = state.intake.preview;
    preview.sources[preview.rawSource].rawDraft = event.target.value;
  }
});

function showExtracted() {
  const stage = state.intake.preview;
  const source = stage?.sources[stage.rawSource];
  const field = main.querySelector('#extracted');
  if (source && field) field.value = source.rawDraft ?? source.raw;
}

document.addEventListener('toggle', (event) => {
  if (event.target.matches?.('.raw-panel[open]')) showExtracted();
  if (event.target.matches?.('.study-calendar') && event.target.isConnected) state.calendarOpen = event.target.open;
}, true);

document.addEventListener('change', async (event) => {
  const target = event.target;
  if (target.id === 'select-banks') {
    for (const input of modal.querySelectorAll('input[name=selected]')) input.checked = target.checked;
  }
  if (target.name === 'selected') {
    const all = modal.querySelector('#select-banks');
    const picked = modal.querySelectorAll('input[name=selected]:checked').length;
    if (all) {
      all.checked = picked === modal.querySelectorAll('input[name=selected]').length;
      all.indeterminate = picked > 0 && !all.checked;
    }
  }
  if (target.id === 'plan-scope') go(planLink(target.value));
  if (target.id === 'exam-scope') go(examUrl(target.value));
  if (target.id === 'plan-date' && target.value && target.validity.valid) go(planLink(state.route.id, target.value));
  if (target.id === 'bank-filter') {
    state.list.filter = target.value;
    state.list.page = 0;
    document.querySelector('#bank-questions').innerHTML = bankQuestions(activeBank(), state);
  }
  if (target.id === 'intake-target') {
    state.intake.preview.target = target.value;
    document.querySelector('#intake-name-label').hidden = Boolean(target.value);
    document.querySelector('#intake-name').required = !target.value;
  }
  if (target.id === 'preview-filter') {
    Object.assign(state.intake.preview, { filter: target.value, page: 0 });
    render({ keepFocus: true });
  }
  if (target.id === 'raw-source') {
    state.intake.preview.rawSource = Number(target.value);
    showExtracted();
  }
  if (target.id === 'edit-type') {
    for (const option of modal.querySelectorAll('[data-option-key]')) {
      option.hidden = target.value === 'judge' && !'AB'.includes(option.dataset.optionKey) && !option.querySelector('input').value.trim();
    }
  }
  if (target.id === 'file-input') await intakeFiles(Array.from(target.files));
  if (target.id === 'backup-file' && target.files.length) {
    const [file] = target.files;
    target.value = '';
    void write(async () => {
      if (file.size > 40 * 1024 * 1024) throw new Error('备份文件超过 40 MB。');
      let contents;
      try { contents = JSON.parse(await file.text()); }
      catch { throw new Error('备份 JSON 读取失败。'); }
      restoreDialog(contents,file.name);
    });
  }
});

for (const eventName of ['dragover', 'dragleave', 'drop']) {
  document.addEventListener(eventName, (event) => {
    const zone = event.target.closest('#drop-zone');
    if (!zone) return;
    event.preventDefault();
    zone.classList.toggle('dragging', eventName === 'dragover');
    if (eventName === 'drop') void intakeFiles(Array.from(event.dataTransfer.files));
  });
}

window.addEventListener('keydown', (event) => {
  if (state.route.page !== 'practice' || modal.open || busy || state.session?.finishedAt || event.altKey || event.metaKey || event.ctrlKey || event.isComposing || event.repeat) return;
  if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const key = event.key.toUpperCase();
  if (key.length === 1 && CHOICES.includes(key)) {
    const option = main.querySelector('[data-choice="' + key + '"]');
    if (option && !option.disabled) {
      event.preventDefault();
      option.click();
    }
  }
  if (event.key === 'Enter' && !event.target.closest?.('button, a')) {
    const next = document.querySelector('#main-practice-action');
    if (next && !next.disabled) {
      event.preventDefault();
      next.click();
    }
  }
});

try {
  await initialize();
  await refresh();
  if (state.banks.length && !state.checkpoints.some(row => row.id === 'checkpoint:'+localDay())) {
    await saveDailyBackup();
  }
  for (const plan of state.plans.values()) {
    if (plan.start <= localDay() && (plan.anchor !== localDay() || plan.end < localDay())) await rebalance(plan.bankId);
    if (modal.open) break;
  }
  loaded = true;
  onRoute();
} catch (error) {
  main.setAttribute('aria-busy', 'false');
  main.innerHTML = empty('alert', '题序启动失败', error.message || '请使用启动脚本打开题序。');
}
