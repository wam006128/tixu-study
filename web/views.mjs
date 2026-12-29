import { lastMistake, displayOptions, levelOf, levels, streakOf, target, reviewDay, reviewQueue } from './study.mjs';
import { answerState, coverage, examPool, examScope, examUrl, fullStreak, verdict } from './exam.mjs';
import { completionCounts, monthStart, completed, remainingPlan, addDays, dailyWork, dayCount, localDay, planKey, planLink, quota, readyIds, selectedDay } from './plan.mjs';
import { ACCEPT } from './files.mjs';
import { problems, TYPES } from './parse.mjs';
import { stats } from './data.mjs';
import { action, bankLink, button, empty, esc, heading, historyLink, icon, link, percent, shortDate, tag, tally } from './ui.mjs';

const menu = [
  ['home', '练习总览', 'home'], ['library', '我的题库', 'books'],
  ['plan', '学习计划', 'calendar'], ['mistakes', '错题本', 'repeat'], ['favorites', '收藏', 'star']
];
const delivery = ['backup', '数据备份', 'archive'];
const brand = `<a href="#home" class="brand"><img src="assets/mark.svg" alt="" width="38" height="38"><span>题序<small>私人题库</small></span></a>`;

export function navigation(page, count) {
  const current = page === 'bank' ? 'library' : page;
  const item = ([id, label, symbol]) =>
    `<a class="nav-item ${current === id ? 'active' : ''}" href="#${id}" ${current === id ? 'aria-current="page"' : ''}>${icon(symbol)}<span>${label}</span>${id === 'mistakes' && count ? `<small>${count}</small>` : ''}</a>`;
  return `<div class="rail-main">${brand}<nav aria-label="学习导航">${menu.map(item).join('')}</nav></div>
    <div class="rail-foot"><nav aria-label="数据管理">${item(delivery)}</nav><div class="local-note">${icon('shield')}<span>本地存储</span></div></div>`;
}

export function mobileHead() {
  return brand;
}

function metrics(state) {
  const { answered, right, attempts, wrong, favorites } = state.totals;
  return `<dl class="metrics">
    <div><dt>已练题目</dt><dd>${tally(answered)}<small>题</small></dd></div>
    <div><dt>总正确率</dt><dd>${percent(right, attempts)}</dd></div>
    <div><dt>待复习错题</dt><dd>${tally(wrong)}<small>题</small></dd></div>
    <div><dt>已收藏</dt><dd>${tally(favorites)}<small>题</small></dd></div>
  </dl>`;
}

function bankStats(bank, state) {
  return state.bankStats.get(bank.id) ?? stats(bank.questions, state.marks);
}

function bankRow(bank, state) {
  const { ready, answered } = bankStats(bank, state);
  return `<a class="bank-row" href="${bankLink(bank.id)}">
    ${bankLabel(bank,state)}<span class="bank-label"><strong>${esc(bank.title)}</strong>
    <small>${tally(bank.questions.length)} 题 · ${ready === bank.questions.length ? '已练 ' + tally(answered) + ' 题' : tally(bank.questions.length - ready) + ' 题待校对'}</small></span>
    ${icon('chevron', 'row-chevron')}</a>`;
}

function shuffleSwitch(state) {
  return '<button type="button" class="order-switch" role="switch" aria-checked="'+state.shuffleOptions+
    '" '+action('toggle-options')+'>新一轮选项乱序<i aria-hidden="true"></i></button>';
}

function mastery(counts, state, detailed) {
  const items = Object.entries(levels);
  const segments = items.map(([key]) =>
    '<i class="'+key+'" style="flex-grow:'+counts[key]+'"></i>').join('');
  const labels = items.map(([key,label]) =>
    '<span><i class="'+key+'"></i>'+label+' <b>'+tally(counts[key])+'</b></span>').join('');
  return '<section class="study-status" aria-label="学习进度"><div class="study-status-head">'+
    '<span>已掌握 <strong>'+tally(counts.mastered)+'</strong> / '+tally(counts.ready)+'</span>'+
    shuffleSwitch(state)+'</div>'+
    (detailed ? '<div class="level-meter" aria-hidden="true">'+segments+'</div><div class="level-legend">'+labels+'</div>' : '')+
    '</section>';
}

function modes(state, bankId = '') {
  const choice = (key, label, glyph, actionName) => {
    const row = state.sessions.get(key);
    const exam = actionName === 'exam-center';
    const resume = !exam && row && (!row.planUrl || state.plans.get(key)?.createdAt === row.epoch) &&
      !row.finishedAt && (!bankId || row.bankId === bankId);
    const status = exam ? (row && !row.finishedAt ? '继续 · 已答 '+answeredCount(row)+' / 20' : '20 题 · 25 分')
      : resume ? '继续 · 已答 ' + answeredCount(row) + ' / ' + row.ids.length
      : actionName === 'open-plan' ? (state.plans.has(key) ? '打开日程表' : '安排每日题量') : '开始练习';
    const attrs = resume ? action('resume-mode', key) : action(actionName, bankId);
    return '<button type="button" class="mode-choice" '+attrs+'>'+icon(glyph)+'<span>'+label+'<small>'+status+'</small></span>'+icon('arrow')+'</button>';
  };
  return '<section class="modes" aria-label="练习模式">'+
    choice('sequence','顺序刷题','sequence',bankId ? 'start-default' : 'sequence-all')+
    choice('shuffle','随机刷题','shuffle','shuffle-now')+
    choice(planKey(bankId),'日程刷题','calendar','open-plan')+
    choice(examScope(bankId),'模拟考','exam','exam-center')+'</section>'+
    mastery(bankId ? state.bankStats.get(bankId) : state.totals,state,Boolean(bankId));
}

export function home(state) {
  const bank = state.banks[0];
  const when = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  const primary = link('导入题库', '#import', 'upload', 'cover-import');
  return `${heading('练习总览', when)}
    <section class="study-cover">
      <div>${bank ? '<p>全部题库 · '+tally(state.banks.length)+' 个题库</p>' : ''}
        <h2>${bank ? '共 '+tally(state.totals.ready)+' 题可练习' : '建立你的第一套题库'}</h2>
        ${bank ? '' : '<p>支持文档、表格、图片和文本</p>'}${primary}
      </div>
      <img src="assets/study-desk.webp" alt="" width="1000" height="667">
    </section>
    ${state.totals.ready ? modes(state) : ""}
    ${Array.from(state.sessions).filter(([key,row]) => !row.finishedAt && (key === 'review' || (row.planUrl && row.bankId && state.plans.get(key)?.createdAt === row.epoch))).map(([key,row]) => button('继续 · '+row.title,'resume-mode',{value:key,variant:'secondary'})).join('')}
    ${state.plans.size ? todayStrip(state) : ''}
    ${metrics(state)}
    ${state.banks.length ? '<section class="recent-shelf"><h2>最近题库</h2><div class="bank-list">'+state.banks.slice(0,4).map(item=>bankRow(item,state)).join('')+'</div></section>' : ''}`;
}

function bankLabel(bank, state) {
  if (!state.bankNumbers || state.bankNumbers.source !== state.banks) {
    state.bankNumbers = {source:state.banks, map:new Map(state.banks.map((row,i)=>[row.id,i+1]))};
  }
  const number = state.bankNumbers.map.get(bank.id) ?? 1;
  return '<span class="book-index" data-tone="' + ((number - 1) % 5) + '" aria-label="题库 ' + number + '">' + String(number).padStart(2,'0') + '</span>';
}

function fileActions(bank) {
  return button('导出题库','export-bank',{value:bank.id,glyph:'download',variant:'secondary'}) +
    button('分享','share-options',{value:bank.id,glyph:'send',variant:'secondary'});
}

export function library(state) {
  const add = link('导入题库','#import','upload','primary');
  const rows = state.banks.map(bank => {
    const counts = bankStats(bank,state);
    const pending = bank.questions.length - counts.ready;
    return `<article class="shelf-row">
      <a class="shelf-open" href="${bankLink(bank.id)}">
        ${bankLabel(bank,state)}
        <div><h2>${esc(bank.title)}</h2><p>${tally(bank.questions.length)} 题 · 已练 ${tally(counts.answered)} 题${pending ? ' · '+tally(pending)+' 题待校对' : ''}</p>
        <progress aria-label="已练题数" value="${counts.answered}" max="${bank.questions.length || 1}"></progress></div>
        ${icon('arrow')}
      </a>
      <div class="shelf-actions">${fileActions(bank)}</div>
    </article>`;
  }).join('');
  const batch = rows ? button('批量管理','batch-banks',{variant:'secondary'}) : '';
  const bin = button('回收站'+(state.trash.length ? ' · '+state.trash.length : ''),'open-trash',{variant:'secondary',glyph:'trash'});
  return heading('我的题库', tally(state.banks.length)+' 个题库', bin + batch + (rows ? add : '')) +
    (rows ? '<div class="shelf">'+rows+'</div>' : empty('books','还没有题库','导入文件或粘贴题目后，就可以开始练习。',link('导入题库','#import','upload','primary')));
}

function paginate(index, length, size, event) {
  const pages = Math.max(1, Math.ceil(length / size));
  if (pages <= 1) return '';
  return `<div class="pagination"><span>第 ${index + 1} / ${pages} 页</span>
    ${button('上一页', event, { value: index - 1, disabled: index === 0, variant: 'secondary' })}
    ${button('下一页', event, { value: index + 1, disabled: index + 1 >= pages, variant: 'secondary' })}</div>`;
}

function mistakeDetails(mark) {
  const time = lastMistake(mark);
  const date = time ? new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(time) : '旧记录无日期';
  return '<div class="mistake-details"><span>累计错 '+tally(mark.attempts-mark.correct)+' 次 · 最近 '+esc(date)+'</span>'+
    button('移出错题本','dismiss-mistake',{value:mark.id,variant:'quiet'})+'</div>';
}

function questionLine(question, bank, state, previewIndex, ordinal) {
  const preview = previewIndex !== undefined;
  const issues = problems(question);
  const mark = state.marks.get(question.id);
  const due = reviewDay(mark);
  const status = mark?.needsReview
    ? '连对 '+streakOf(mark)+' / '+target+(due > localDay() ? ' · '+due.slice(5).replace('-','月')+'日复习' : ' · 今日复习')
    : levels[levelOf(mark)];
  const edit = preview ? 'edit-preview' : 'edit-question';
  const value = preview ? previewIndex : question.id;
  const origin = [preview ? question.source : ordinal ? '' : bank?.title, question.topic, question.number ? '原题 ' + question.number : ''].filter(Boolean).join(' · ');
  return `<article class="question-row ${ordinal ? "numbered" : ""}">
    ${ordinal ? button(String(ordinal),"practice-from",{value:question.id,variant:"ordinal",disabled:Boolean(issues.length),more:'aria-label="从第 '+ordinal+' 题开始练习"'}) : ""}
    <div class="question-desc"><div class="row-meta">${tag(TYPES[question.type])}${origin ? `<span>${esc(origin)}</span>` : ''}
      ${issues.length ? tag('待校对', 'warning') : !preview && mark?.attempts ? '<span class="study-note">'+status+'</span>' : ''}${preview && question.ocr ? tag('OCR', 'warning') : ''}</div>
      <button type="button" class="question-link" ${action(edit, value)}>${esc(question.stem || '题干待填写')}</button>
      ${state.route.page === 'mistakes' && mark?.needsReview ? mistakeDetails(mark) : ''}
      ${preview ? `<p>${esc(issues.length ? issues.join('、') : '答案 ' + question.answer.join('、') + ' · ' + question.options.length + ' 个选项')}</p>` : ''}
    </div>
    <div class="row-actions">
      ${preview ? `${button('校对', edit, { value, variant: 'quiet' })}
        <button class="icon-button" type="button" aria-label="移除此题" ${action('remove-preview', value)}>${icon('cross')}</button>`
        : `<button class="icon-button star-button ${mark?.favorite ? 'selected' : ''}" type="button" aria-label="${mark?.favorite ? '取消收藏' : '收藏题目'}" aria-pressed="${Boolean(mark?.favorite)}" ${action('favorite', value)}>${icon('star')}</button>`}
    </div>
  </article>`;
}

export function bankQuestions(bank, state) {
  const { query, filter, page } = state.list;
  const keyword = query.trim().toLocaleLowerCase();
  const matched = bank.questions.filter((q) => {
    if (keyword && ![q.stem, q.topic, q.number].some((field) => field?.toLocaleLowerCase().includes(keyword))) return false;
    if (Object.hasOwn(levels,filter)) return !problems(q).length && levelOf(state.marks.get(q.id)) === filter;
    if (filter === 'pending') return problems(q).length > 0;
    return !filter || q.type === filter;
  });
  const pageSize = 18;
  const current = Math.min(page, Math.max(0, Math.ceil(matched.length / pageSize) - 1));
  return matched.length ? `<div class="question-list">${matched.slice(current * pageSize, (current + 1) * pageSize).map((q,ix) => questionLine(q,bank,state,undefined,current*pageSize+ix+1)).join('')}</div>
    ${paginate(current, matched.length, pageSize, 'bank-page')}` : empty('search', '没有找到题目', '试试其他关键词或调整题型筛选。');
}

export function bankView(bank, state) {
  const counts = bankStats(bank, state);
  const meta = tally(bank.questions.length) + ' 题 · ' + tally(counts.ready) + ' 题可练习';
  const choose = (value) => state.list.filter === value ? 'selected' : '';
  return `${heading(bank.title, meta, fileActions(bank) + button('管理', 'bank-menu', { value: bank.id, variant: 'secondary' }) +
    button('练习设置', 'configure', { value: bank.id, glyph: 'arrow', variant: 'primary', disabled: !counts.ready }), historyLink('我的题库'))}
    ${counts.ready ? modes(state,bank.id) : ""}
    <section class="panel bank-panel">
      <div class="toolbar">
        <label class="search-field">${icon('search')}<input type="search" id="bank-search" placeholder="搜索题干、章节或题号" aria-label="搜索题目" value="${esc(state.list.query)}"></label>
        <label class="select-field"><span class="sr-only">筛选题型或掌握程度</span><select id="bank-filter"><option value="">全部题目</option>
          ${Object.entries(TYPES).map(([key, label]) => `<option value="${key}" ${choose(key)}>${label}</option>`).join('')}
          <option value="pending" ${choose('pending')}>待校对</option>
          <optgroup label="掌握程度">${Object.entries(levels).map(([key,label]) =>
            '<option value="'+key+'" '+choose(key)+'>'+label+' · '+counts[key]+'</option>').join('')}</optgroup></select></label>
        ${button('新增一题', 'new-question', { value: bank.id, glyph: 'plus', variant: 'quiet' })}
      </div>
      <div id="bank-questions">${bankQuestions(bank, state)}</div>
    </section>`;
}

export function review(state, kind) {
  const isWrong = kind === 'mistakes';
  const matched = reviewQueue(state,isWrong);
  const ready = matched.filter(item => item.ready);
  const today = localDay();
  const due = ready.filter(item => item.due <= today).length;
  const partial = isWrong && due > 0 && due < ready.length;
  const title = isWrong ? '错题本' : '收藏';
  const perPage = 18;
  const page = Math.min(state.reviewPage, Math.max(0, Math.ceil(matched.length / perPage) - 1));
  return `${heading(title, matched.length ? tally(matched.length) + ' 题' : '',
    button(isWrong ? '重练全部' : '练习收藏', 'review-start', { value:kind, variant:partial ? 'secondary' : 'primary', disabled:!ready.length })+
    (partial ? button('复习今日 '+due+' 题','review-start',{value:'due',variant:'primary'}) : ''))}
    ${isWrong && ready.length ? '<div class="review-guide"><div><strong>今日复习 '+due+' 题</strong>'+
      '<p>答对后隔 1 天、3 天再练，连对 3 次移出错题本。提前练习也计入连对。</p></div>'+shuffleSwitch(state)+'</div>' : ''}
    ${matched.length ? `<div class="panel"><div class="question-list">${matched.slice(page * perPage, (page + 1) * perPage).map(({ question, bank }) => questionLine(question, bank, state)).join('')}</div>
      ${paginate(page, matched.length, perPage, 'review-page')}</div>`
    : empty(isWrong ? 'repeat' : 'star', isWrong ? '暂时没有待复习的错题' : '还没有收藏题目',
      isWrong ? '答错的题会出现在这里，连续答对 3 次后移出待复习列表。' : '点击题目旁边的星标，之后可以集中练习。', link('打开我的题库', '#library', 'books', 'secondary'))}`;
}

function importGuidance() {
  return `<details class="guide"><summary>查看文件和答案格式</summary><div class="guide-body">
    <p><strong>文档与图片</strong>　Word .docx、.docm，PDF，PNG、JPG、WebP、BMP。旧版 .doc 请先另存为 .docx。扫描件使用本地 OCR。</p>
    <p><strong>表格</strong>　.xlsx、.xls、.xlsm、.xlsb、.ods、.csv、.tsv。推荐表头「题干、A、B、C、D、答案」，可附题型、章节、解析。</p>
    <p><strong>文本</strong>　TXT、Markdown 或直接粘贴。保留题号和 A.、（B）等选项标记。参考答案可逐题标注或放在题末。有重号时，请在答案表注明章节或题型。</p>
    <p><strong>JSON</strong>　题目数组或含 questions 的对象。每题使用 stem、options、answer，可加 type 和 explanation。</p>
    ${button('下载 CSV 模板', 'template', { glyph: 'download', variant: 'secondary' })}</div></details>`;
}

export function importView(state) {
  const task = state.intake;
  const isPaste = task.tab === 'paste';
  const stage = task.preview;
  const control = stage ? '' : link('我的题库', '#library', 'books', 'secondary');
  const intro = heading(stage ? '校对并入库' : '导入题库', stage ? '' : '把已有题目和参考答案整理进你的题库。', control);
  if (!stage) {
    return `${intro}<section class="panel intake-panel">
      <div class="tabs" aria-label="导入方式"><button type="button" aria-pressed="${!isPaste}" class="tab ${!isPaste ? 'active' : ''}" ${action('intake-tab', 'file')}>选择文件</button>
        <button type="button" aria-pressed="${isPaste}" class="tab ${isPaste ? 'active' : ''}" ${action('intake-tab', 'paste')}>粘贴题目</button></div>
      ${isPaste ? `<form id="paste-form" class="paste-form"><label for="pasted">题目和答案</label>
        <textarea id="pasted" name="pasted" rows="11" placeholder="1. 下列说法正确的是（　）&#10;A. 选项一&#10;B. 选项二&#10;答案：A">${esc(task.paste)}</textarea>
        <button class="btn primary" type="submit">${icon('arrow')}识别题目</button></form>` : `
        <input id="file-input" type="file" accept="${ACCEPT}" multiple hidden>
        <div class="drop-zone" id="drop-zone"><div class="drop-icon">${icon('upload')}</div>
        <h2>把文件拖到这里</h2><p>Word、PDF、图片、电子表格、文本或题库 JSON</p>
        ${button('选择文件', 'choose-files', { glyph: 'plus', variant: 'primary', disabled: task.running })}<small>可多选 · 单个文件最多 40 MB</small></div>`}
      ${task.running ? `<div class="intake-status" role="status"><span id="import-status">${esc(task.status)}</span>
        ${button('取消', 'cancel-import', { variant: 'quiet' })}</div>` : ''}
      ${task.errors.length ? `<ul class="intake-errors">${task.errors.map((error) => `<li>${esc(error)}</li>`).join('')}</ul>` : ''}
    </section>${importGuidance()}`;
  }

  const all = stage.questions.map((question, index) => ({ question, index, pending: problems(question).length > 0 }));
  const pending = all.filter((item) => item.pending).length;
  const typeCounts = new Map();
  for (const { question } of all) typeCounts.set(question.type, (typeCounts.get(question.type) ?? 0) + 1);
  const recognizedTypes = Object.keys(TYPES).filter((kind) => typeCounts.has(kind));
  const summary = recognizedTypes.map((kind) => TYPES[kind] + ' ' + tally(typeCounts.get(kind))).join(' · ');
  const source = stage.sources.length === 1 ? stage.sources[0].name : stage.sources.length + ' 份来源';
  const skipped = [...new Set(stage.sources.flatMap((item) => [...(item.skipped ?? [])]))];
  const messages = [...task.errors, ...stage.sources.filter((item) => !item.recognized && !item.skipped?.size)
    .map((item) => item.name + ' · 没有识别出题目，可以检查提取的文字。')];
  const rawSources = stage.sources.map((item, index) => ({ ...item, index })).filter((item) => item.raw);
  const matching = all.filter((item) => stage.filter === 'pending' ? item.pending : !stage.filter || item.question.type === stage.filter);
  const perPage = 12;
  const page = Math.min(stage.page, Math.max(0, Math.ceil(matching.length / perPage) - 1));
  const cleaned = matching.slice(page * perPage, (page + 1) * perPage);
  const filterOption = (key, title) => `<option value="${key}" ${stage.filter === key ? 'selected' : ''}>${esc(title)}</option>`;
  return `${intro}<div class="preview-layout">
    <section class="panel preview-panel">
      <div class="preview-top"><div><h2>${esc(source)}</h2><p>识别出 ${tally(stage.questions.length)} 题${pending ? ' · ' + tally(pending) + ' 题待校对' : ''}</p></div>
        ${button('重新导入', 'reset-intake', { variant: 'secondary' })}</div>
      ${stage.sources.some((item) => item.ocr) ? '<p class="notice">图片或扫描件经过文字识别。请重点核对题号、选项字母和答案。</p>' : ''}
      ${pending ? '<p class="notice">待校对题可以保存，补全后即可参与练习。</p>' : ''}
      ${skipped.length ? `<p class="notice">发现${esc(skipped.join('、'))}。本次入库范围为单选题、多选题和判断题。</p>` : ''}
      ${messages.length ? `<ul class="intake-errors">${messages.map((error) => `<li>${esc(error)}</li>`).join('')}</ul>` : ''}
      ${all.length ? `<div class="toolbar"><p class="muted">${esc(summary)}</p>
        <label class="select-field"><span class="sr-only">筛选导入预览</span><select id="preview-filter">
          ${filterOption('', '全部题目')}${filterOption('pending', '待校对 ' + tally(pending))}
          ${recognizedTypes.map((kind) => filterOption(kind, TYPES[kind])).join('')}</select></label></div>` : ''}
      ${cleaned.length ? `<div class="question-list">${cleaned.map(({ question, index }) => questionLine(question, null, state, index)).join('')}</div>
        ${paginate(page, matching.length, perPage, 'preview-page')}`
        : all.length ? empty('search', '没有符合筛选的题目', '可更换筛选条件，查看本次导入的其他题目。')
        : empty('file', '没有识别出选择题或判断题', '可以在下方修正提取的文字，补充选项和答案后重新识别。')}
      ${rawSources.length ? `<details class="raw-panel"><summary>查看或修改提取的文字</summary><form id="raw-form">
        ${rawSources.length > 1 ? `<label>原文来源<select id="raw-source">${rawSources.map((item) =>
          `<option value="${item.index}" ${item.index === stage.rawSource ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}</select></label>` : ''}
        <label class="sr-only" for="extracted">提取的文字</label><textarea rows="9" id="extracted" name="extracted"></textarea>
        <p class="muted">重新识别会替换这份原文对应的预览题目。</p>
        <button class="btn secondary" type="submit">从这段文字重新识别</button></form></details>` : ''}
    </section>
    <form class="panel import-save" id="import-save"><div class="import-fields">
      <label>导入到<select name="target" id="intake-target"><option value="">新建题库</option>
        ${state.banks.map((bank) => `<option value="${esc(bank.id)}" ${stage.target === bank.id ? 'selected' : ''}>${esc(bank.title)}</option>`).join('')}</select></label>
      <label ${stage.target ? 'hidden' : ''} id="intake-name-label">题库名称<input name="title" id="intake-name" maxlength="80" value="${esc(stage.title)}" ${stage.target ? '' : 'required'}></label>
      </div><button class="btn primary" type="submit" ${stage.questions.length ? '' : 'disabled'}>${icon('check')}确认入库</button></form></div>`;
}

function answeredCount(round) {
  if (round.mode === 'exam') return round.ids.filter(id => round.drafts[id]?.length).length;
  return Object.keys(round.results).length;
}

function examReport(state, session) {
  const records = state.exams.filter(row => row.bankId === (session.bankId || ''));
  const position = records.findIndex(row => row.id === session.logId);
  const streak = fullStreak(position >= 0 ? records.slice(0,position + 1) : records);
  const replay = state.route.page === 'paper';
  const title = replay ? '第 '+(position + 1)+' 次模拟考' : '模拟考成绩';
  const score = session.score;
  const counts = {right:0, wrong:0, partial:0, blank:0};
  for (const id of session.ids) counts[answerState(session.results[id])] += 1;
  const correct = session.ids.filter(id => session.results[id]?.correct);
  const singles = correct.filter(id => session.ids.indexOf(id)<15).length;
  const multiples = correct.length - singles;
  return `${heading(title,session.title,link('历次成绩',examUrl(session.bankId),'calendar','secondary'))}
    <section class="panel exam-result">
      <div><h2>${score}<small> / 25 分</small></h2><strong>${verdict(score)}</strong></div>
      <p>单选答对 ${singles} / 15，得 ${singles} 分　·　多选答对 ${multiples} / 5，得 ${multiples*2} 分</p>
      <p class="exam-breakdown"><span>答对 ${counts.right}</span><span>答错 ${counts.wrong}</span><span>漏选 ${counts.partial}</span><span>未答 ${counts.blank}</span></p>
      <p>${streak >= 5 ? '已连续 '+streak+' 次满分，笃定，大概率能过。' : '连续满分 '+streak+' / 5 次'}</p>
      <div class="summary-actions">${replay ? '' : button('再考一次','begin-exam',{value:session.bankId ?? '',variant:'primary'})}
      ${correct.length < 20 ? button('查看失分题','jump',{value:session.ids.findIndex(id=>!session.results[id]?.correct),variant:'secondary'}) : ''}</div>
    </section>${answerPanel(state,session)}`;
}

export function examView(state) {
  const bankId = state.route.id || '';
  const scope = (id,title) => '<option value="'+esc(id)+'" '+(id===bankId?'selected':'')+'>'+esc(title)+'</option>';
  const head = heading('模拟考','选择题专项', '<label class="plan-scope">考试范围<select id="exam-scope">'+
    scope('','全部题库')+state.banks.map(row=>scope(row.id,row.title)).join('')+'</select></label>');
  const key = examScope(bankId);
  const current = state.sessions.get(key);
  const active = current && !current.finishedAt;
  const pool = examPool(state.banks,state.exams,bankId);
  const reach = coverage(pool);
  const records = state.exams.filter(row => row.bankId === bankId);
  const streak = fullStreak(records);
  const insufficient = [];
  if (pool.single.length < 15) insufficient.push('单选还差 '+(15-pool.single.length)+' 题');
  if (pool.multiple.length < 5) insufficient.push('多选还差 '+(5-pool.multiple.length)+' 题');
  const when = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  const start = active ? button('继续考试 · 已答 '+answeredCount(current)+' / 20','resume-mode',{value:key,variant:'primary'}) :
    insufficient.length ? link('导入题库','#import','upload','primary') : button('开始模拟考','begin-exam',{value:bankId,variant:'primary'});
  const history = records.slice().reverse().map((record,i) => {
    const body = '<b>第 '+(records.length-i)+' 次</b><time>'+when.format(new Date(record.round))+
      '</time><strong>'+record.score+' / 25</strong><span>'+verdict(record.score)+'</span>';
    return record.archived
      ? '<li><a href="#paper/'+encodeURIComponent(record.id)+'">'+body+'<em>回看 '+icon('chevron')+'</em></a></li>'
      : '<li><div>'+body+'<em>仅成绩</em></div></li>';
  }).join('');
  return `${head}<section class="panel exam-info">
      <div class="exam-banner"><h2>20 道选择题</h2><strong>满分 25 分</strong></div>
      <div class="exam-lines">
        <span>单选题</span><span>15 题 × 1 分</span><b>15 分</b>
        <span>多选题</span><span>5 题 × 2 分</span><b>10 分</b>
      </div>
      <p>交卷后统一判分。多选题须全部选对，漏选、多选均得 0 分。</p>
      ${reach.total ? '<div class="exam-reach"><div><b>题库覆盖 '+Math.floor(reach.seen*100/reach.total)+'%</b><span>还剩 '+(reach.total-reach.seen)+' 题未考</span></div>'+
        '<progress value="'+reach.seen+'" max="'+reach.total+'" aria-label="已考题数"></progress>'+
        '<small>单选 '+reach.single.seen+' / '+reach.single.total+'　多选 '+reach.multiple.seen+' / '+reach.multiple.total+'　含跨题库模考</small></div>' : ''}
      <p class="exam-scale"><span>25 分通过</span><span>21–24 分可惜</span><span>15–20 分勉勉强强</span><span>低于 15 分勤加练习</span></p>
      ${insufficient.length ? '<p class="notice">'+insufficient.join('，')+'。只计入可练习且去重后的选择题。</p>' : ''}
      <div class="exam-actions">${start}${active ? '' : shuffleSwitch(state)}</div>
    </section>
    <section class="exam-history"><header><h2>历次成绩</h2><strong>连续满分 ${streak} 次</strong></header>
      <p>${streak >= 5 ? '连续五次满分，笃定，大概率能过。' : '同一范围连得 5 次满分即可达标。'}</p>
      ${records.length ? '<ol>'+history+'</ol>' : '<p class="muted">交卷后在这里查看每次成绩。</p>'}
    </section>`;
}

function answerGrid(state, session) {
  return session.ids.map((id, index) => {
    const result = session.results[id];
    const current = index === (session.finishedAt ? state.reviewIndex : session.index);
    const status = result ? answerState(result) : session.drafts[id]?.length ? 'draft' : 'blank';
    const label = {right:'答对',wrong:'答错',partial:'漏选',blank:'未答',draft:session.mode === 'exam' ? '已选' : '待提交'}[status];
    return `<button type="button" class="jump ${status}" aria-label="第 ${index+1} 题，${label}"
      ${current ? 'aria-current="step"' : ''} ${action('jump',index)} ${session.cards?.[index] || state.byQuestion.has(id) ? '' : 'disabled'}>${index+1}</button>`;
  }).join('');
}

function answerPanel(state, session) {
  const total = session.ids.length;
  const done = answeredCount(session);
  return `<aside class="panel answer-panel ${session.mode === 'exam' && !session.finishedAt ? 'exam-sheet' : ''}" id="answers">
    <div class="answer-head"><h2>答题卡</h2><span>已答 ${done} / ${total}</span></div>
    <progress value="${done}" max="${total}" aria-label="本轮完成题数"></progress>
    ${total > 20 ? `<form id="locate-number" autocomplete="off"><input name="number" type="number" inputmode="numeric" required aria-label="输入题号" min="1" max="${total}" placeholder="输入题号"><button type="submit" class="btn secondary">跳转</button></form>` : ""}
    <div class="answer-grid" role="group" aria-label="按题号跳转">${answerGrid(state,session)}</div>
    ${session.mode === 'exam' && !session.finishedAt ? '<p class="exam-legend">蓝灰色为已答，白底为未答。</p>' : `<div class="answer-legend"><span><i class="right">${icon('check')}</i>答对</span><span><i class="wrong">${icon('cross')}</i>答错</span>${session.mode === 'exam' ? '<span><i class="partial"></i>漏选</span>' : ''}<span><i></i>未答</span></div>`}
    ${session.finishedAt || (session.mode === 'exam' && session.index + 1 === total) ? '' : session.mode === 'exam' ? button('交卷','finish-confirm',{variant:'primary finish-button'}) : button('结束本轮','finish-confirm',{variant:'secondary finish-button'})}</aside>`;
}

export function practice(state) {
  let session = state.session;
  if (!session) return `${heading('练习')}${empty('book', '还没有进行中的练习', '从题库选一组题，开始本轮练习。', link('打开我的题库', '#library', 'books', 'primary'))}`;
  if (session.finishedAt && state.reviewIndex == null) return summary(state);
  if (session.finishedAt) session = {...session,index:state.reviewIndex};
  const id = session.ids[session.index];
  const exam = session.mode === 'exam';
  const entry = session.cards?.[session.index] ?? state.byQuestion.get(id);
  const result = session.results[id];
  const total = session.ids.length;
  const side = answerPanel(state,session);
  const mode = exam ? '模拟考' : session.planUrl ? '日程刷题' : session.mode === 'shuffle' ? '随机练习' : session.mode === 'mistakes' ? '错题重练' : session.mode === 'favorites' ? '收藏练习' : '顺序练习';
  const top = heading(session.finishedAt ? '回看本轮' : mode, session.planUrl || exam ? session.title : '',
    session.finishedAt ? '' : exam ? link('保存退出',examUrl(session.bankId),'back','secondary') : link('退出并保存', session.planUrl || (session.bankId ? bankLink(session.bankId) : '#home'), 'back', 'secondary'));
  if (!entry) return `${top}<div class="practice-layout">${empty('alert', '原题已移除', '可以跳到本轮的其他题目。', button('下一题', 'next', { glyph: 'arrow', variant: 'primary' }))}${side}</div>`;

  const { question } = entry;
  const chosen = result?.chosen ?? session.drafts[id] ?? [];
  const multiple = question.type === 'multiple';
  const expected = result?.answer ?? question.answer;
  const favorite = Boolean(state.marks.get(id)?.favorite);
  const options = displayOptions(question,session.orders?.[id]);
  const labels = keys => options.filter(option => keys.includes(option.key)).map(option => option.label).join('、');
  const mark = state.marks.get(id);
  return `${top}<div class="practice-layout"><section class="panel practice-card" id="question-card">
    ${exam ? `<p class="exam-position">${session.index < 15 ? "一、单选题　每题 1 分" : "二、多选题　每题 2 分"}</p>` : ""}
    <div class="question-source">${bankLabel(entry.bank,state)}<strong>${esc(entry.bank.title)}</strong>${question.number ? `<span>原题 ${esc(question.number)}</span>` : ""}</div>
    <div class="practice-meta"><div class="row-meta">${tag(TYPES[question.type], 'type-tag')}<button class="jump-link" type="button" ${action("show-grid")} aria-controls="answers">第 ${session.index + 1} / ${total} 题 · 答题卡 ${icon("down")}</button>
      ${question.topic ? `<span>·　${esc(question.topic)}</span>` : ''}</div>
      <button type="button" class="icon-button star-button ${favorite ? 'selected' : ''}" aria-label="${favorite ? '取消收藏' : '收藏这题'}" aria-pressed="${favorite}" ${action('favorite', id)}>${icon('star')}</button></div>
    <h2 tabindex="-1" id="question-title">${esc(question.stem)}</h2>
    ${session.finishedAt ? (result ? '' : '<p class="multi-hint">本轮未作答</p>') : result ? '' : exam ? '<p class="multi-hint">交卷前可改答，交卷后统一判分。</p>' : '<p class="multi-hint">' + (multiple ? '可选多项，选完后统一提交' : '点选即判分') + '</p>'}
    <div class="options" role="group" aria-label="答案选项">
      ${options.map((option) => {
        const picked = chosen.includes(option.key);
        const variant = result ? expected.includes(option.key) ? ' correct-option' : picked ? ' wrong-option' : '' : picked ? ' picked' : '';
        return `<button type="button" class="option${variant}" data-choice="${option.label}" ${action('choose', option.key)} aria-pressed="${picked}" ${result || session.finishedAt ? 'disabled' : ''}>
          <span class="option-key">${option.label}</span><span>${esc(option.text)}</span>
          ${result && variant ? icon(variant === ' correct-option' ? 'check' : 'cross', 'option-status') : ''}</button>`;
      }).join('')}
    </div>
    <div id="answer-feedback" aria-live="polite">${session.finishedAt && !result ? '<p>正确答案　'+esc(labels(expected))+'</p>' : result ?
      `<div class="feedback ${result.correct ? 'success' : 'error'}"><strong>${icon(result.correct ? 'check' : 'alert')}${{right:'回答正确',wrong:'回答有误',partial:'漏选',blank:'未作答'}[answerState(result)]}</strong>
        <p>${exam ? '我的答案　'+esc(labels(chosen) || '未答')+'　·　' : ''}正确答案　${esc(labels(expected) || expected.join('、'))}</p>
        ${!session.finishedAt && mark?.needsReview ? '<p>连对 '+streakOf(mark)+' / '+target+'　'+(result.correct ? '下次复习 '+reviewDay(mark).slice(5) : '已加入错题本')+'</p>' : ''}
        ${question.explanation ? `<p class="explanation">${esc(question.explanation)}</p>` : ''}</div>` : ''}</div>
    <footer class="practice-footer">${button('上一题', 'previous', { glyph: 'back', variant: 'secondary', disabled: session.index === 0 })}
      <div>${session.finishedAt ? button('返回结果','show-summary',{variant:'secondary'}) + button('下一题','next',{variant:'primary',disabled:session.index+1===total})
        : exam ? button(session.index === total-1 ? '交卷' : '下一题','next',{variant:'primary',more:'id="main-practice-action"'})
        : result ? button(session.index === total - 1 ? '查看本轮结果' : '下一题', 'next', { glyph: 'arrow', variant: 'primary', more: 'id="main-practice-action"' })
        : button('跳过', 'next', { variant: 'quiet' }) + (multiple ? button('提交答案', 'submit-answer', { glyph: 'check', variant: 'primary', disabled: !chosen.length || Boolean(problems(question).length), more: 'id="main-practice-action"' }) : '')}</div></footer>
  </section>${side}</div><p class="keyboard-note">键盘 A–H 选项 · Enter ${exam ? session.index+1===total ? '交卷' : '下一题' : multiple && !result ? '提交多选答案' : '进入下一题'}</p>`;
}

function summary(state) {
  const session = state.session;
  if (session.mode === 'exam') return examReport(state,session);
  const results = Object.values(session.results);
  const right = results.filter((answer) => answer.correct).length;
  const wrong = results.length - right;
  const title = esc(session.title);
  return `${heading('本轮练习结束', session.title)}
    <section class="panel summary-panel" aria-label="${title}练习结果">
      <dl class="metrics"><div><dt>本轮正确率</dt><dd>${percent(right, results.length)}</dd></div>
        <div><dt>答对</dt><dd>${right}<small>题</small></dd></div>
        <div><dt>答错</dt><dd>${wrong}<small>题</small></dd></div>
        <div><dt>未作答</dt><dd>${session.ids.length - results.length}<small>题</small></dd></div></dl>
      <div class="summary-actions">${session.planUrl && state.plans.has(planKey(session.bankId)) && remainingPlan(state.plans.get(planKey(session.bankId)),state).ids.length ? button("继续刷后续题目","advance-plan",{variant:"primary"}) : ""}${session.planUrl ? link('返回学习计划', session.planUrl, 'calendar', 'secondary') : ''}
        ${button('再刷一遍', 'retry-round', { glyph: 'repeat', variant: 'secondary' })}
        ${button('重练本轮错题', 'round-mistakes', { glyph: 'repeat', variant: 'primary', disabled: !wrong })}
        ${session.bankId ? link('查看题库', bankLink(session.bankId), 'books', 'secondary') : ''}</div>
    </section>${answerPanel(state,session)}`;
}

function checkpointList(state) {
  const when = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  const rows = state.checkpoints.map(row =>
    '<li><div><strong>'+(row.reason === 'restore' ? '恢复前备份' : '自动备份')+' · '+row.count+' 个题库</strong>'+
    '<time>'+when.format(row.time)+'</time></div><div class="checkpoint-actions">'+
    button('恢复','restore-local',{value:row.id,variant:'secondary'})+
    button('导出','export-local',{value:row.id,variant:'quiet'})+
    button('删除','delete-local',{value:row.id,variant:'quiet'})+'</div></li>').join('');
  return '<section class="checkpoint-list"><h2>本机备份</h2>'+
    '<p>保留最近 3 个学习日的备份，恢复前另存一份。卸载或清除应用数据会一并删除本机备份。</p>'+
    (state.backupWarning ? '<p class="notice">自动备份失败，请检查剩余空间并导出备份。</p>' : '')+
    (rows ? '<ul>'+rows+'</ul>' : '<p>导入题库或完成练习后自动保存。</p>')+'</section>';
}

export function backup(state) {
  return `${heading('数据备份', '题库和学习进度保存在当前设备，可导出到其他设备。')}
    <div class="library-grid"><section class="panel backup-card"><div class="bank-icon">${icon('download')}</div><h2>导出备份</h2>
      <p>包含 ${tally(state.banks.length)} 个题库、学习计划、掌握进度、错题、收藏和历次模拟考。</p>
      ${button('下载备份 JSON', 'export-backup', { glyph: 'download', variant: 'primary' })}</section>
    <section class="panel backup-card"><div class="bank-icon">${icon('archive')}</div><h2>恢复备份</h2>
      <p>可合并、覆盖同一题库，或保留较新记录。</p><input type="file" id="backup-file" accept=".json" hidden>
      ${button('选择备份文件', 'read-backup', { glyph: 'upload', variant: 'secondary' })}</section></div>${checkpointList(state)}`;
}

function todayStrip(state) {
  const today = localDay();
  const plans = [...state.plans.values()];
  const plan = plans.find((row) => row.start <= today && today <= row.end) ?? plans[0];
  const work = dailyWork(plan, selectedDay(plan, today), state);
  const label = today < plan.start ? plan.start + ' 开始' : today > plan.end ? '查看往期练习'
    : '今天已刷 ' + work.done + ' / ' + work.ids.length + ' 题';
  const bank = state.banks.find((item) => item.id === plan.bankId);
  return `<a href="${planLink(plan.bankId)}" class="plan-strip">${icon('calendar')}<span>${esc(bank?.title ?? '全部题库')}</span>
    <strong>${esc(label)}</strong>${icon('arrow')}</a>`;
}

function planEntries(state, work, plan) {
  const page = Math.max(0, Math.min(state.planPage ?? 0, Math.floor((work.ids.length - 1) / 10)));
  return `<ol class="day-list">${work.ids.slice(page * 10, page * 10 + 10).map((id,offset) => {
    const { bank, question } = state.byQuestion.get(id);
    const done = completed(plan,id,state);
    return `<li><button type="button" class="day-target" ${action("day-target",id)}><b>${page*10+offset+1}</b><span><small>${esc(bank.title)} · ${esc(TYPES[question.type])}</small>
      <strong>${esc(question.stem)}</strong></span><span>${done ? tag('已刷', 'day-done') : '未刷'}</span></button></li>`;
  }).join('')}</ol>${paginate(page, work.ids.length, 10, 'plan-page')}`;
}

function dateRibbon(plan, state, index, days, today) {
  const first = Math.max(0, Math.min(index - 3, days - 7));
  return Array.from({ length: Math.min(days, 7) }, (_, offset) => {
    const at = first + offset;
    const date = addDays(plan.start, at);
    const work = dailyWork(plan, at, state);
    return `<a href="${planLink(plan.bankId, date)}" ${index === at ? 'aria-current="date"' : ''} aria-label="${date}，已刷 ${work.done} / ${work.ids.length} 题">
      <span>${date === today ? '今天' : date.slice(5).replace('-', '/')}</span>
      <strong>${work.ids.length ? work.ids.length + ' 题' : '休息'}</strong>
      <small>${work.ids.length && !work.pending.length ? '已刷完' : work.done ? '已刷 ' + work.done : ''}</small></a>`;
  }).join('');
}

function dayActions(state, plan, date, work) {
  const round = state.sessions.get(planKey(plan.bankId));
  const resume = round?.planUrl === planLink(plan.bankId,date) && !round.finishedAt && round.epoch === plan.createdAt;
  const partial = work.done && work.pending.length;
  return `<div class="day-actions">
    ${resume ? button('继续当天练习','resume-mode',{value:planKey(plan.bankId),variant:'primary'}) : ''}
    ${!resume && partial ? button('练剩下的 ' + work.pending.length + ' 题', 'plan-practice', { value: 'pending', variant: 'primary' }) : ''}
    ${resume ? '' : button(work.done === work.ids.length ? '再刷一遍' : '顺序刷题', 'plan-practice', { value: 'sequence', variant: resume || partial ? 'secondary' : 'primary' })}
    ${button('随机刷题', 'plan-practice', { value: 'shuffle', glyph: 'shuffle', variant: 'secondary' })}</div>`;
}

function calendar(state, bankId, plan, date) {
  const counts = completionCounts(state.days,plan,bankId);
  const month = state.calendarMonth || date.slice(0,7);
  const start = monthStart(month);
  const previous = monthStart(month,-1);
  const next = monthStart(month,1);
  const offset = (new Date(start+'T00:00:00Z').getUTCDay()+6)%7;
  const length = next ? dayCount(start,next)-1 : 31;
  const today = localDay();
  let total = 0;
  const cells = Array.from({length},(_,index) => {
    const day = addDays(start,index);
    const count = counts.get(day) ?? 0;
    total += count;
    const label = day+'，完成 '+count+' 题';
    const text = '<span>'+(index+1)+'</span><small>'+(count ? count+' 题' : '—')+'</small>';
    const css = 'class="calendar-day'+(count ? ' studied' : '')+'" aria-label="'+label+'"'+(day === today ? ' aria-current="date"' : '');
    return plan && day >= plan.start && day <= plan.end
      ? '<a href="'+planLink(bankId,day)+'" '+css+'>'+text+'</a>' : '<div '+css+'>'+text+'</div>';
  });
  const step = (value,label,glyph) => button(label,'calendar-month',{value:value.slice(0,7),variant:'quiet',glyph,disabled:!value});
  return '<details class="study-calendar"'+(state.calendarOpen?' open':'')+'><summary>完成日历 <span>'+month.replace('-',' 年 ')+' 月 · '+total+' 题</span></summary>'+
    '<div class="calendar-nav">'+step(previous,'上月','back')+button('本月','calendar-month',{value:today.slice(0,7),variant:'quiet'})+step(next,'下月','arrow')+'</div>'+
    '<div class="calendar-grid">'+[...'一二三四五六日'].map(day=>'<b>'+day+'</b>').join('')+
    '<i aria-hidden="true" style="display:'+(offset?'block':'none')+';grid-column:span '+Math.max(1,offset)+'"></i>'+cells.join('')+
    '</div><p>按本计划的实际作答日期统计，同一题每天计一次。点击计划内日期可查看当天安排。</p></details>';
}

export function schedule(state) {
  const bankId = state.route.id || '';
  const bank = state.banks.find((row) => row.id === bankId);
  const total = bank ? bankStats(bank, state).ready : state.totals.ready;
  const plan = state.plans.get(planKey(bankId));
  const scope = (id, title) => `<option value="${esc(id)}" ${id === bankId ? 'selected' : ''}>${esc(title)}${state.plans.has(planKey(id)) ? ' · 已排期' : ''}</option>`;
  const head = heading('学习计划', tally(total) + ' 题可练习',
    '<label class="plan-scope">计划范围<select id="plan-scope">' + scope('', '全部题库') +
    state.banks.map((row) => scope(row.id, row.title)).join('') + '</select></label>',
    bank ? historyLink(bank.title, bankLink(bank.id)) : '');
  if (bankId && !bank) return empty('books', '这个题库已移除', '可以切换到总计划。', link('全部题库', '#plan', 'calendar', 'primary'));
  if (!total) return head + empty('books', '暂时没有可练习的题目', '导入题目或补全选项和答案后，就能安排每日练习。',
    bank ? link('去校对', bankLink(bank.id), 'book', 'primary') : link('导入题库', '#import', 'upload', 'primary'));
  const shuffle = button(bank ? '全库随机刷题' : '全部题库随机刷题', 'shuffle-now', { value: bankId, glyph: 'shuffle', variant: 'secondary' });
  if (!plan) {
    return head + empty('calendar', '想在哪天刷完？', '选好起止日期，把 ' + tally(total) + ' 道题均分到每天。每天分到的题可以反复练习。',
      button('设置学习计划', 'set-plan', { variant: 'primary' }) + shuffle) +
      (state.days.some(row => row.bankId === bankId) ? calendar(state,bankId,null,localDay()) : '');
  }
  const today = localDay();
  const days = dayCount(plan.start, plan.end);
  const index = selectedDay(plan, state.route.day || today);
  const date = addDays(plan.start, index);
  const work = dailyWork(plan, index, state);
  const assigned = new Set(plan.ids);
  const ready = readyIds(state, bankId);
  const count = ready.filter((id) => assigned.has(id)).length;
  const done = plan.done.filter(id => state.byQuestion.has(id)).length;
  const title = date === today ? '今日练习' : new Intl.DateTimeFormat('zh-CN', { timeZone: 'UTC', month:'long', day:'numeric', weekday:'short' }).format(new Date(date));
  const controls = (day, label, glyph) => day >= 0 && day < days
    ? link(label, planLink(bankId, addDays(plan.start, day)), glyph, 'secondary')
    : button(label, 'none', { glyph, variant: 'secondary', disabled: true });
  const difference = ready.some(id => !assigned.has(id) && !completed(plan,id,state)) || count !== plan.ids.length;
  return `${head}
    ${calendar(state,bankId,plan,date)}
    <section class="panel schedule">
      <header class="plan-head"><div><h2>${plan.start.replaceAll('-', '.')} 至 ${plan.end.replaceAll('-', '.')}</h2>
        <p>${days} 天 · ${quota(plan.ids.length, dayCount(plan.anchor ?? plan.start,plan.end))} · 已刷 ${tally(done)} / ${tally(new Set([...plan.ids,...plan.done]).size)} 题</p></div>
        <div class="plan-tools">${button('重排剩余题目','rebalance-plan',{variant:'secondary'}) + button('调整计划', 'set-plan', { variant: 'secondary' })}${button('移除计划', 'clear-plan', { variant: 'quiet' })}</div></header>
      ${difference ? '<p class="notice">可练题目有变化。调整计划后会重新分配现有题目。</p>' : ''}
      <div class="plan-picker">${controls(index - 1, '前一天', 'back')}
        <input id="plan-date" type="date" min="${plan.start}" max="${plan.end}" value="${date}" aria-label="查看日期">
        ${controls(index + 1, '后一天', 'arrow')}
        ${date !== today && today >= plan.start && today <= plan.end ? link('回到今天',planLink(bankId),'','quiet') : ''}
      </div>
      <div class="remaining-tools">${remainingPlan(plan,state).ids.length ? button("提前刷剩余题目","ahead-now",{value:bankId,variant:"secondary"}) : button("开启下一轮","rebalance-plan",{variant:"secondary"})}</div>
      <nav class="date-ribbon" aria-label="每日题量">${dateRibbon(plan, state, index, days, today)}</nav>
      <div class="day-body"><h2>${title}<small>第 ${index + 1} 天 · 已刷 ${work.done} / ${work.ids.length} 题</small></h2>
        ${work.ids.length ? dayActions(state, plan, date, work) + planEntries(state, work, plan)
          : '<p class="muted">这天没有新题，可以换个日期复习。</p>'}
      </div>
    </section>
    <div class="plan-foot"><p>日程内每题计一次进度。可提前刷后面的题，也可反复练习。</p>${shuffle}</div>`;
}

