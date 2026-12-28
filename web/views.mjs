import { completed, remainingPlan, addDays, dailyWork, dayCount, localDay, planKey, planLink, quota, readyIds, selectedDay } from './plan.mjs';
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
  return brand + link('导入', '#import', 'upload', 'primary mobile-import');
}

function metrics(state) {
  const { answered, right, attempts, wrong, favorites } = state.totals;
  return `<dl class="metrics">
    <div><dt>已练题目</dt><dd>${tally(answered)}<small>题</small></dd></div>
    <div><dt>总正确率</dt><dd>${percent(right, attempts)}</dd></div>
    <div><dt>待复习错题</dt><dd><a href="#mistakes">${tally(wrong)}<small>题</small></a></dd></div>
    <div><dt>已收藏</dt><dd><a href="#favorites">${tally(favorites)}<small>题</small></a></dd></div>
  </dl>`;
}

function bankStats(bank, state) {
  return state.bankStats.get(bank.id) ?? stats(bank.questions, state.marks);
}

function bankRow(bank, state) {
  const { ready, answered } = bankStats(bank, state);
  return `<a class="bank-row" href="${bankLink(bank.id)}">
    <span class="bank-icon">${icon('book')}</span><span class="bank-label"><strong>${esc(bank.title)}</strong>
    <small>${tally(bank.questions.length)} 题 · ${ready === bank.questions.length ? '已练 ' + tally(answered) + ' 题' : tally(bank.questions.length - ready) + ' 题待校对'}</small></span>
    <span class="bank-date">${shortDate(bank.updatedAt)}</span>${icon('chevron', 'row-chevron')}</a>`;
}

function modes(state, bankId = '') {
  const choice = (key, label, glyph, actionName) => {
    const row = state.sessions.get(key);
    const resume = row && (!row.planUrl || state.plans.get(key)?.createdAt === row.epoch) && !row.finishedAt && (!bankId || row.bankId === bankId);
    const status = resume ? '继续 · 已答 ' + Object.keys(row.results).length + ' / ' + row.ids.length : actionName === 'open-plan' ? (state.plans.has(key) ? '打开日程表' : '安排每日题量') : '开始练习';
    const attrs = resume ? action('resume-mode', key) : action(actionName, bankId);
    return '<button type="button" class="mode-choice" '+attrs+'>'+icon(glyph)+'<span>'+label+'<small>'+status+'</small></span>'+icon('arrow')+'</button>';
  };
  return '<section class="modes" aria-label="练习模式">'+
    choice('sequence','顺序刷题','book',bankId ? 'start-default' : 'sequence-all')+
    choice('shuffle','随机刷题','shuffle','shuffle-now')+
    choice(planKey(bankId),'日程刷题','calendar','open-plan')+'</section>';
}

export function home(state) {
  const bank = state.banks.find((item) => bankStats(item, state).ready > 0) || state.banks[0];
  const when = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  const count = bank ? bankStats(bank, state).ready : 0;
  const title = bank?.title ?? '建立你的第一套题库';
  const summary = bank ? (bank.source ? bank.source + ' · ' : '') + tally(count) + ' 题可练习'
      : '导入试卷、复习资料或已有题库';
  const primary = link('导入题库', '#import', 'upload', 'hero-btn');
  return `${heading('练习总览', when, link('导入题库', '#import', 'plus', 'primary desktop-import'))}
    <section class="hero" aria-label="快速练习">
      <div class="hero-copy"><h2>${esc(title)}</h2><p>${esc(summary)}</p>
        <div class="hero-actions">${bank ? link("查看题库",bankLink(bank.id),"books","hero-nav") : primary}</div>
      </div>
      <div class="hero-visual"><img src="assets/study-desk.webp" fetchpriority="high" alt="" width="1000" height="667"></div>
    </section>
    ${state.totals.ready ? modes(state) : ""}
    ${Array.from(state.sessions).filter(([key,row]) => !row.finishedAt && (key === 'review' || (row.planUrl && row.bankId && state.plans.get(key)?.createdAt === row.epoch))).map(([key,row]) => button('继续 · '+row.title,'resume-mode',{value:key,variant:'secondary'})).join('')}
    ${state.plans.size ? todayStrip(state) : ''}
    ${metrics(state)}
    <section class="home-lower">
      <div class="library-panel"><header class="section-head"><h2>我的题库</h2><a href="#library">查看全部 ${icon('arrow')}</a></header>
        <div class="bank-list">${state.banks.length ? state.banks.slice(0, 4).map((item) => bankRow(item, state)).join('') : '<p class="muted">导入的题库会出现在这里。</p>'}</div>
      </div>
      <a href="#import" class="import-shortcut"><span class="shortcut-icon">${icon('upload')}</span><span><strong>从资料导入</strong><small>Word、PDF、Excel、图片或文本</small></span>${icon('arrow', 'row-chevron')}</a>
    </section>`;
}

export function library(state) {
  return `${heading('我的题库', tally(state.banks.length) + ' 个题库', link('导入题库', '#import', 'plus', 'primary'))}
    ${state.banks.length ? `<div class="library-grid">${state.banks.map((bank) => {
      const counts = bankStats(bank, state);
      return `<article class="library-card"><span class="bank-icon">${icon('book')}</span>
        <h2><a href="${bankLink(bank.id)}">${esc(bank.title)}</a></h2>
        <p>${tally(bank.questions.length)} 题 · ${tally(counts.answered)} 题已练${bank.questions.length > counts.ready ? ' · ' + tally(bank.questions.length - counts.ready) + ' 题待校对' : ''}</p>
        <div class="card-actions">${link('查看题库', bankLink(bank.id), '', 'secondary')}
        ${button('练习', 'configure', { value: bank.id, glyph: 'arrow', disabled: !counts.ready, variant: 'quiet' })}</div></article>`;
    }).join('')}</div>` : empty('books', '还没有题库', '导入一份包含题目和答案的文件，或粘贴题目。', link('导入题库', '#import', 'plus', 'primary'))}`;
}

function paginate(index, length, size, event) {
  const pages = Math.max(1, Math.ceil(length / size));
  if (pages <= 1) return '';
  return `<div class="pagination"><span>第 ${index + 1} / ${pages} 页</span>
    ${button('上一页', event, { value: index - 1, disabled: index === 0, variant: 'secondary' })}
    ${button('下一页', event, { value: index + 1, disabled: index + 1 >= pages, variant: 'secondary' })}</div>`;
}

function questionLine(question, bank, state, previewIndex) {
  const preview = previewIndex !== undefined;
  const issues = problems(question);
  const mark = state.marks.get(question.id);
  const edit = preview ? 'edit-preview' : 'edit-question';
  const value = preview ? previewIndex : question.id;
  const origin = [question.topic || (preview ? question.source : bank?.title), question.number ? '原题 ' + question.number : ''].filter(Boolean).join(' · ');
  return `<article class="question-row">
    <div class="question-desc"><div class="row-meta">${tag(TYPES[question.type])}${origin ? `<span>${esc(origin)}</span>` : ''}
      ${issues.length ? tag('待校对', 'warning') : ''}${preview && question.ocr ? tag('OCR', 'warning') : ''}</div>
      <button type="button" class="question-link" ${action(edit, value)}>${esc(question.stem || '题干待填写')}</button>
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
    if (filter === 'pending') return problems(q).length > 0;
    return !filter || q.type === filter;
  });
  const pageSize = 18;
  const current = Math.min(page, Math.max(0, Math.ceil(matched.length / pageSize) - 1));
  return matched.length ? `<div class="question-list">${matched.slice(current * pageSize, (current + 1) * pageSize).map((q) => questionLine(q, bank, state)).join('')}</div>
    ${paginate(current, matched.length, pageSize, 'bank-page')}` : empty('search', '没有找到题目', '试试其他关键词或调整题型筛选。');
}

export function bankView(bank, state) {
  const counts = bankStats(bank, state);
  const meta = tally(bank.questions.length) + ' 题 · ' + tally(counts.ready) + ' 题可练习';
  const choose = (value) => state.list.filter === value ? 'selected' : '';
  return `${heading(bank.title, meta, button('管理与分享', 'bank-menu', { value: bank.id, variant: 'secondary' }) +
    button('练习设置', 'configure', { value: bank.id, glyph: 'arrow', variant: 'primary', disabled: !counts.ready }), historyLink('我的题库'))}
    ${counts.ready ? modes(state,bank.id) : ""}
    <section class="panel bank-panel">
      <div class="toolbar">
        <label class="search-field">${icon('search')}<input type="search" id="bank-search" placeholder="搜索题干、章节或题号" aria-label="搜索题目" value="${esc(state.list.query)}"></label>
        <label class="select-field"><span class="sr-only">筛选题型</span><select id="bank-filter"><option value="">全部题目</option>
          ${Object.entries(TYPES).map(([key, label]) => `<option value="${key}" ${choose(key)}>${label}</option>`).join('')}
          <option value="pending" ${choose('pending')}>待校对</option></select></label>
        ${button('新增一题', 'new-question', { value: bank.id, glyph: 'plus', variant: 'quiet' })}
      </div>
      <div id="bank-questions">${bankQuestions(bank, state)}</div>
    </section>`;
}

export function review(state, kind) {
  const isWrong = kind === 'mistakes';
  const matched = Array.from(state.byQuestion.values()).filter(({ question }) => state.marks.get(question.id)?.[isWrong ? 'needsReview' : 'favorite'])
    .sort((a, b) => (state.marks.get(b.question.id)?.lastAt ?? 0) - (state.marks.get(a.question.id)?.lastAt ?? 0));
  const ready = matched.filter(({ question }) => !problems(question).length);
  const title = isWrong ? '错题本' : '收藏';
  const perPage = 18;
  const page = Math.min(state.reviewPage, Math.max(0, Math.ceil(matched.length / perPage) - 1));
  return `${heading(title, matched.length ? tally(matched.length) + ' 题' : '',
    button(isWrong ? '重练错题' : '练习收藏', 'review-start', { value: kind, glyph: 'arrow', variant: 'primary', disabled: !ready.length }))}
    ${matched.length ? `<div class="panel"><div class="question-list">${matched.slice(page * perPage, (page + 1) * perPage).map(({ question, bank }) => questionLine(question, bank, state)).join('')}</div>
      ${paginate(page, matched.length, perPage, 'review-page')}</div>`
    : empty(isWrong ? 'repeat' : 'star', isWrong ? '暂时没有待复习的错题' : '还没有收藏题目',
      isWrong ? '答错的题会出现在这里，重新答对后会移出待复习列表。' : '点击题目旁边的星标，之后可以集中练习。', link('打开我的题库', '#library', 'books', 'secondary'))}`;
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

function answerGrid(state, session, group) {
  const from = group * 40;
  return session.ids.slice(from, from + 40).map((id, index) => {
    const at = from + index;
    const result = session.results[id];
    const status = result ? result.correct ? 'right' : 'wrong' : '';
    return `<button type="button" class="jump ${status} ${at === session.index ? 'current' : ''}" aria-label="第 ${at + 1} 题${result ? result.correct ? '，答对' : '，答错' : '，未答'}" ${at === session.index ? 'aria-current="step"' : ''} ${action('jump', at)} ${state.byQuestion.has(id) ? '' : 'disabled'}><span>${at + 1}</span>${result ? icon(result.correct ? 'check' : 'cross') : ''}</button>`;
  }).join('');
}

export function practice(state) {
  const session = state.session;
  if (!session) return `${heading('练习')}${empty('book', '还没有进行中的练习', '从题库选一组题，开始本轮练习。', link('打开我的题库', '#library', 'books', 'primary'))}`;
  if (session.finishedAt) return summary(state);
  const id = session.ids[session.index];
  const entry = state.byQuestion.get(id);
  const result = session.results[id];
  const total = session.ids.length;
  const completed = Object.keys(session.results).length;
  const gridPage = state.gridPage ?? Math.floor(session.index / 40);
  const side = `<aside class="panel answer-panel"><div class="answer-head"><h2>答题卡</h2><span>${completed} / ${total}</span></div>
    <progress value="${completed}" max="${total}" aria-label="本轮完成题数"></progress>
    <div class="answer-grid">${answerGrid(state, session, gridPage)}</div>
    ${paginate(gridPage, total, 40, 'grid-page')}
    <div class="answer-legend"><span><i class="right">${icon('check')}</i>答对</span><span><i class="wrong">${icon('cross')}</i>答错</span><span><i></i>未答</span></div>
    ${button('结束本轮', 'finish-confirm', { variant: 'secondary finish-button' })}</aside>`;
  const top = heading(session.title, session.mode === 'shuffle' ? '随机练习' : session.mode === 'mistakes' ? '错题重练' : session.mode === 'favorites' ? '收藏练习' : '顺序练习',
    link('退出并保留进度', session.planUrl || '#home', '', 'secondary'), historyLink(session.planUrl ? '学习计划' : '练习总览', session.planUrl || '#home'));
  if (!entry) return `${top}<div class="practice-layout">${empty('alert', '原题已移除', '可以跳到本轮的其他题目。', button('下一题', 'next', { glyph: 'arrow', variant: 'primary' }))}${side}</div>`;

  const { question } = entry;
  const chosen = result?.chosen ?? session.drafts[id] ?? [];
  const multiple = question.type === 'multiple';
  const expected = result?.answer ?? question.answer;
  const favorite = Boolean(state.marks.get(id)?.favorite);
  const answers = question.options.filter((option) => expected.includes(option.key));
  return `${top}<div class="practice-layout"><section class="panel practice-card" id="question-card">
    <div class="practice-meta"><div class="row-meta">${tag(TYPES[question.type], 'type-tag')}<span>第 ${session.index + 1} / ${total} 题</span>
      ${question.topic ? `<span>·　${esc(question.topic)}</span>` : ''}</div>
      <button type="button" class="icon-button star-button ${favorite ? 'selected' : ''}" aria-label="${favorite ? '取消收藏' : '收藏这题'}" aria-pressed="${favorite}" ${action('favorite', id)}>${icon('star')}</button></div>
    <h2 tabindex="-1" id="question-title">${esc(question.stem)}</h2>
    ${result ? '' : '<p class="multi-hint">' + (multiple ? '可选多项，选完后统一提交' : '点选即判分') + '</p>'}
    <div class="options" role="group" aria-label="答案选项">
      ${question.options.map((option) => {
        const picked = chosen.includes(option.key);
        const variant = result ? expected.includes(option.key) ? ' correct-option' : picked ? ' wrong-option' : '' : picked ? ' picked' : '';
        return `<button type="button" class="option${variant}" data-choice="${option.key}" ${action('choose', option.key)} aria-pressed="${picked}" ${result ? 'disabled' : ''}>
          <span class="option-key">${option.key}</span><span>${esc(option.text)}</span>
          ${result && variant ? icon(variant === ' correct-option' ? 'check' : 'cross', 'option-status') : ''}</button>`;
      }).join('')}
    </div>
    <div id="answer-feedback" aria-live="polite">${result ?
      `<div class="feedback ${result.correct ? 'success' : 'error'}"><strong>${icon(result.correct ? 'check' : 'alert')}${result.correct ? '回答正确' : '回答有误'}</strong>
        <p>正确答案　${esc(answers.map((o) => o.key).join('、') || expected.join('、'))}</p>
        ${question.explanation ? `<p class="explanation">${esc(question.explanation)}</p>` : ''}</div>` : ''}</div>
    <footer class="practice-footer">${button('上一题', 'previous', { glyph: 'back', variant: 'secondary', disabled: session.index === 0 })}
      <div>${result ? button(session.index === total - 1 ? '查看本轮结果' : '下一题', 'next', { glyph: 'arrow', variant: 'primary', more: 'id="main-practice-action"' })
        : button('跳过', 'next', { variant: 'quiet' }) + (multiple ? button('提交答案', 'submit-answer', { glyph: 'check', variant: 'primary', disabled: !chosen.length || Boolean(problems(question).length), more: 'id="main-practice-action"' }) : '')}</div></footer>
  </section>${side}</div><p class="keyboard-note">键盘 A–H 选项 · Enter ${multiple && !result ? '提交多选答案' : '进入下一题'}</p>`;
}

function summary(state) {
  const session = state.session;
  const results = Object.values(session.results);
  const right = results.filter((answer) => answer.correct).length;
  const wrong = results.length - right;
  const title = esc(session.title);
  return `${heading('本轮练习结束', session.title, link('回到总览', '#home', '', 'secondary'))}
    <section class="panel summary-panel" aria-label="${title}练习结果">
      <dl class="metrics"><div><dt>本轮正确率</dt><dd>${percent(right, results.length)}</dd></div>
        <div><dt>答对</dt><dd>${right}<small>题</small></dd></div>
        <div><dt>答错</dt><dd>${wrong}<small>题</small></dd></div>
        <div><dt>未作答</dt><dd>${session.ids.length - results.length}<small>题</small></dd></div></dl>
      <div class="summary-actions">${session.planUrl && state.plans.has(planKey(session.bankId)) && remainingPlan(state.plans.get(planKey(session.bankId)),state).ids.length ? button("继续刷后续题目","advance-plan",{variant:"primary"}) : ""}${session.planUrl ? link('返回学习计划', session.planUrl, 'calendar', 'secondary') : ''}
        ${button('再刷一遍', 'retry-round', { glyph: 'repeat', variant: 'secondary' })}
        ${button('重练本轮错题', 'round-mistakes', { glyph: 'repeat', variant: 'primary', disabled: !wrong })}
        ${session.bankId ? link('查看题库', bankLink(session.bankId), 'books', 'secondary') : link('我的题库', '#library', 'books', 'secondary')}</div>
    </section>`;
}

export function backup(state) {
  return `${heading('数据备份', '导出题库和做题记录，或将备份合并到当前浏览器。')}
    <div class="library-grid"><section class="panel backup-card"><div class="bank-icon">${icon('download')}</div><h2>导出备份</h2>
      <p>包含 ${tally(state.banks.length)} 个题库、学习计划、正确率记录、错题和收藏。</p>
      ${button('下载备份 JSON', 'export-backup', { glyph: 'download', variant: 'primary' })}</section>
    <section class="panel backup-card"><div class="bank-icon">${icon('archive')}</div><h2>恢复备份</h2>
      <p>合并缺失的题库、学习计划和练习记录。</p><input type="file" id="backup-file" accept=".json" hidden>
      ${button('选择备份文件', 'read-backup', { glyph: 'upload', variant: 'secondary' })}</section></div>`;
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
  const page = Math.min(state.planPage ?? 0, Math.floor((work.ids.length - 1) / 10));
  return `<ol class="day-list" start="${page * 10 + 1}">${work.ids.slice(page * 10, page * 10 + 10).map((id) => {
    const { bank, question } = state.byQuestion.get(id);
    const done = completed(plan,id,state);
    return `<li><div><small>${esc(bank.title)} · ${esc(TYPES[question.type])}</small>
      <p>${esc(question.stem)}</p></div><span>${done ? tag('已刷', 'day-done') : '未刷'}</span></li>`;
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
    ${button(work.done === work.ids.length ? '再刷一遍' : '顺序刷题', 'plan-practice', { value: 'sequence', variant: resume || partial ? 'secondary' : 'primary' })}
    ${button('随机刷题', 'plan-practice', { value: 'shuffle', glyph: 'shuffle', variant: 'secondary' })}</div>`;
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
      button('设置学习计划', 'set-plan', { variant: 'primary' }) + shuffle);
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

