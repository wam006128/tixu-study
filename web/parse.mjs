export const TYPES = { single: '单选题', multiple: '多选题', judge: '判断题' };
export const CHOICES = 'ABCDEFGH';
export const MAX_QUESTIONS = 10000;

const clean = (value) => String(value ?? '').replace(/\r\n?/g, '\n').trim();
const fold = (value) => clean(value).normalize('NFKC').replace(/\s+/gu, '').toLowerCase();
const asKey = (value) => clean(value).normalize('NFKC').toUpperCase();
const standardOptions = () => [{ key: 'A', text: '正确' }, { key: 'B', text: '错误' }];

export function questionType(value) {
  const text = fold(value).replace(/[_/-]/gu, '');
  if (/^(?:judge|boolean|truefalse|tf|判断|正误|对错)(?:题)?$/u.test(text)) return 'judge';
  if (/^(?:multi(?:ple)?|multiselect|multipleanswers|checkbox|多项选择|多选|不定项(?:选择)?)(?:题)?$/u.test(text)) return 'multiple';
  if (/^(?:single|singlechoice|singleselect|radio|单项选择|单选)(?:题)?$/u.test(text)) return 'single';
  return '';
}

function unsupportedType(value) {
  const text = fold(value).replace(/[_-]/gu, '');
  if (/^(?:填空|fillin(?:theblank)?|blank)(?:题)?$/u.test(text)) return '填空题';
  if (/^(?:简答|问答|shortanswer)(?:题)?$/u.test(text)) return '简答题';
  if (/^(?:材料分析|材料|案例分析)(?:题)?$/u.test(text)) return '材料分析题';
  if (/^(?:分析论述|论述|essay)(?:题)?$/u.test(text)) return '论述题';
  if (/^(?:辨析|计算|编程)(?:题)?$/u.test(text)) return text.replace(/题$/u, '') + '题';
  return '';
}

function noteSkipped(skipped, type) {
  if (type) skipped?.add(type);
}

function truthValue(value) {
  const text = fold(value).replace(/[.。]$/u, '');
  if (/^(?:true|t|正确|对|是|真|√|✓|✔)$/u.test(text)) return true;
  if (/^(?:false|f|错误|不正确|错|不对|否|假|×|✗|✘|x)$/u.test(text)) return false;
  return undefined;
}

export function answerKeys(value, options, type) {
  if (Array.isArray(value)) {
    const groups = value.map((entry) => answerKeys(entry, options, type));
    if (groups.some((keys) => keys.length === 0)) return [];
    return [...new Set(groups.flat())].sort();
  }
  const answer = clean(value).normalize('NFKC')
    .replace(/^(?:正确答案|参考答案|答案|答|answer)\s*:\s*/iu, '')
    .replace(/[。.]$/u, '').replace(/^[[(【]\s*|\s*[\])】]$/gu, '').trim();
  if (type === 'judge') {
    const truth = truthValue(answer);
    if (truth !== undefined) {
      const matching = options.filter((option) => truthValue(option.text) === truth);
      return matching.length === 1 ? [matching[0].key] : [];
    }
  }
  const upper = answer.toUpperCase().replace(/[\s、,;\/|+&]+|\bAND\b|[和与及]/gu, '');
  if (/^[A-H]+$/u.test(upper)) return [...new Set(upper)].sort();
  const labeled = answer.match(/^([A-H])[.、:)]\s*(.+)$/iu);
  if (labeled && options.some((option) => option.key === asKey(labeled[1]) && fold(labeled[2]) === fold(option.text))) {
    return [asKey(labeled[1])];
  }
  const exact = options.filter((option) => answer && fold(option.text) === fold(answer));
  return exact.length === 1 ? [exact[0].key] : [];
}

function readOptions(raw) {
  const candidates = Array.isArray(raw) ? raw : raw && typeof raw === 'object'
    ? Object.entries(raw).map(([key, text]) => ({ key, text }))
    : clean(raw).split(/\n|[|｜]/u);
  if (typeof raw === 'string' && candidates.length === 1) {
    const inline = separateOptions(candidates[0], 'A');
    if (inline.options.length >= 2 && !inline.text) return inline.options;
  }
  return candidates.slice(0, CHOICES.length).map((entry, index) => {
    if (entry && typeof entry === 'object') {
      const label = asKey(entry.key ?? entry.label ?? CHOICES[index]);
      const key = /^[1-8]$/u.test(label) ? CHOICES[Number(label) - 1] : label;
      return { key, text: clean(entry.text ?? entry.value ?? entry.content) };
    }
    const text = clean(entry);
    const prefix = optionMarks(text).find((hit) => hit.start === 0 && !hit.loose);
    return prefix ? { key: prefix.key, text: text.slice(prefix.end) } : { key: CHOICES[index], text };
  }).filter((option) => option.text && /^[A-H]$/u.test(option.key));
}

const typeOf = (input) => input.type ?? input.kind ?? input.questionType ?? input.question_type ?? input.题型;

export function normalizeQuestion(input, source = '') {
  const declared = questionType(typeOf(input));
  const rawOptions = input.options ?? input.choices ?? input.选项;
  const flagged = Array.isArray(rawOptions) ? rawOptions.flatMap((option, index) =>
    option?.isCorrect === true || option?.correct === true ? [option.key ?? option.label ?? CHOICES[index]] : []) : [];
  const rawAnswer = input.answer ?? input.answerKeys ?? input.correctAnswer ?? input.correctAnswers ??
    input.correct_answer ?? input.correct ?? input.答案 ?? flagged;
  const supplied = readOptions(rawOptions);
  const values = supplied.map((option) => truthValue(option.text));
  const booleanOptions = values.length === 2 && values.includes(true) && values.includes(false);
  const inferJudge = booleanOptions || (!supplied.length && truthValue(rawAnswer) !== undefined);
  const mode = declared || (inferJudge ? 'judge' : '');
  const options = mode === 'judge' && supplied.length === 0 ? standardOptions() : supplied;
  const answer = answerKeys(rawAnswer, options, mode);
  return {
    stem: clean(input.stem ?? input.question ?? input.questionText ?? input.question_text ?? input.prompt ?? input.title ?? input.题干 ?? input.题目),
    options, answer, type: mode || (answer.length > 1 ? 'multiple' : 'single'),
    explanation: clean(input.explanation ?? input.analysis ?? input.reason ?? input.解析),
    source: source || clean(input.source), topic: clean(input.topic ?? input.chapter ?? input.章节),
    number: clean(input.number ?? input.no ?? input.题号),
    answerNote: clean(input.answerNote) || (!answer.length ? clean(rawAnswer) : ''),
    ...(input.answerIssue ? { answerIssue: clean(input.answerIssue) } : {})
  };
}

export function problems(question) {
  const issues = [];
  const keys = question.options.map((option) => option.key);
  if (!question.stem) issues.push('缺少题干');
  if (keys.length < 2) issues.push('选项少于两项');
  if (new Set(keys).size !== keys.length) issues.push('选项编号重复');
  if (question.type === 'judge' && keys.length > 2) issues.push('判断题应为两个选项');
  if (question.type === 'judge' && keys.length === 2 && truthValue(question.options[0].text) === truthValue(question.options[1].text)) {
    issues.push('判断题需要一项正确和一项错误');
  }
  if (question.answerIssue) issues.push(question.answerIssue);
  else if (!question.answer.length) issues.push('缺少可识别答案');
  else if (question.answer.some((key) => !keys.includes(key))) issues.push('答案对应的选项不存在');
  if (question.type !== 'multiple' && question.answer.length > 1) issues.push('单选或判断只能设一个答案');
  return issues;
}

export function fingerprint(question) {
  return JSON.stringify([fold(question.stem), question.options.map((option) => fold(option.text)).sort()]);
}

export function answerSignature(question) {
  return JSON.stringify(question.answer.map((key) =>
    fold(question.options.find((option) => option.key === key)?.text ?? '[' + key + ']')).sort());
}

const numberPattern = /^(?:第\s*([0-9０-９]{1,5})\s*题\s*[:：.．、]?|[(（]\s*([0-9０-９]{1,5})\s*[)）]|([0-9０-９]{1,5})\s*[.)．、）:：])\s*/u;
const optionPattern = /(?<![A-Za-z0-9])([A-HＡ-Ｈ])[.．、:：)）]\s*|(?<!\S)([a-hａ-ｈ])[.．、:：)）]\s*|(?<!\S)([A-HＡ-Ｈ])[ \t　]+(?=\S)/gu;
const bracketOption = /[（(\[［【]\s*([A-HＡ-Ｈa-hａ-ｈ])\s*[）)\]］】]\s*/gu;
const fieldsPattern = /【\s*(?:(?:参考|正确|标准)?答案|答|(?:答案|参考)?解析|详解)\s*】\s*[:：]?\s*|(?:(?:参考|正确|标准)?答案|答|(?:答案|参考)?解析|详解|\b(?:correct\s+)?answer|\bexplanation)\s*[:：]\s*/giu;
const markedAnswer = /[（(]\s*([A-HＡ-Ｈ](?:[\s、,，;；]*[A-HＡ-Ｈ])*|正确|错误|对|错|√|×|✓|✗|true|false|t)\s*[）)]/giu;
const sectionPrefix = /^(?:(?:第\s*[一二三四五六七八九十百0-9０-９]+\s*(?:大题|部分|类)|[一二三四五六七八九十]+[、.．]|[（(][一二三四五六七八九十]+[）)])\s*[:：、.]?\s*)/u;
const chapterHeading = /^(第\s*[一二三四五六七八九十百0-9０-９]+\s*(?:章|节|单元|篇)|(?:[一二三四五六七八九十]+[．.、]\s*)?导论\s*$)/u;
const typeWords = '单项选择|单选|多项选择|多选|不定项(?:选择)?|判断|正误|对错|选择|简答|问答|填空|材料分析|材料|案例分析|分析论述|论述|辨析|计算|编程';
const typeTag = new RegExp('^[【\\[（(]\\s*(' + typeWords + ')(?:题)?\\s*[】\\]）)]\\s*', 'u');
const typeHeading = new RegExp('^(' + typeWords + ')(?:题)?(?=$|[\\s:：、.．（(]|参考答案|答案)', 'u');
const sheetHeading = new RegExp('^(?:(' + typeWords + ')(?:题)?\\s*|各题\\s*)?((?:参考|正确|标准)?答案(?:汇总|表|区|一览|及解析|与解析)?|answer\\s*key)(?=\\s|[:：]|$)\\s*[:：]?\\s*', 'iu');

function tidyLine(line) {
  return line.replace(/^\s*(?:(?:#{1,6}|[-*+])\s+|>\s*)+/u, '').replace(/\*\*([^*]+)\*\*/gu, '$1').trim();
}

function numberAtStart(line) {
  const match = line.match(numberPattern);
  return match ? { number: asKey(match.slice(1).find(Boolean)), text: line.slice(match[0].length) } : null;
}

function separateFields(line) {
  const hits = [...line.matchAll(fieldsPattern)];
  const extracted = { answers: [] };
  for (const [index, hit] of hits.entries()) {
    const value = line.slice(hit.index + hit[0].length, hits[index + 1]?.index).trim();
    if (/解析|详解|explanation/iu.test(hit[0])) extracted.explanation = value;
    else extracted.answers.push(value);
  }
  return { text: hits.length ? line.slice(0, hits[0].index).trim() : line, ...extracted };
}

function optionMarks(line) {
  const wrapped = [...line.matchAll(bracketOption)].filter((hit) => /\S/u.test(line.slice(hit.index + hit[0].length)));
  const bracketMarks = wrapped.length > 1 ? wrapped : wrapped.filter((hit) => hit.index === 0 && /^[\p{L}\p{N}]/u.test(line.slice(hit[0].length)));
  const brackets = [...line.matchAll(markedAnswer), ...wrapped];
  const plain = [...line.matchAll(optionPattern)].filter((hit) =>
    !brackets.some((bracket) => hit.index > bracket.index && hit.index < bracket.index + bracket[0].length));
  return [...plain, ...bracketMarks].map((hit) => ({
    key: asKey(hit[1] || hit[2] || hit[3]), start: hit.index, end: hit.index + hit[0].length,
    loose: Boolean(hit[3])
  })).sort((a, b) => a.start - b.start);
}

function separateOptions(line, nextKey) {
  const hits = optionMarks(line);
  const first = hits.findIndex((hit) => hit.start === 0 || hit.key === nextKey);
  if (first < 0) return { text: line, options: [] };
  const use = [hits[first]];
  for (const hit of hits.slice(first + 1)) {
    const previous = use.at(-1);
    if (hit.key.charCodeAt(0) === previous.key.charCodeAt(0) + 1) use.push(hit);
  }
  const options = use.map((hit, index) => ({
    key: hit.key,
    text: line.slice(hit.end, use[index + 1]?.start).replace(index + 1 < use.length ? /[ \t;；|｜]+$/u : /[ \t]+$/u, '').trim()
  }));
  return { text: line.slice(0, use[0].start).trim(), options };
}

function extractSheetKeys(line) {
  const items = [];
  const text = line.normalize('NFKC').replace(/(\d{1,5})\s*[-–—~至]\s*(\d{1,5})\s*[:.]?\s*([A-H]{2,})(?=\s|[、,;。]|$)/giu, (all, start, end, letters) => {
    if (Number(end) - Number(start) + 1 === letters.length) {
      [...letters].forEach((answer, offset) => items.push({ number: String(Number(start) + offset), answer }));
      return ' ';
    }
    return all;
  });
  const entryPattern = /(?:^|[\s、,;])(?:第\s*)?(\d{1,5})\s*(?:题|[.、:)])?\s*[(\[]?\s*(正确|错误|对|错|√|×|true|false|[TF]|[A-H](?:[、,+]*[A-H]){0,7})(?:\s*[)\]])?(?=\s|[、,;。.]|$)/giu;
  const rest = text.replace(entryPattern, (_whole, number, answer) => {
    items.push({ number, answer });
    return ' ';
  });
  return /^[\s、,;。.]*$/u.test(rest) ? items : [];
}

function finishAnswers(blocks, entries) {
  const byNumber = new Map();
  for (const block of blocks) {
    if (!block.number) continue;
    const id = String(Number(block.number));
    if (!byNumber.has(id)) byNumber.set(id, []);
    byNumber.get(id).push(block);
  }
  for (const entry of entries) {
    let matches = (byNumber.get(String(Number(entry.number))) ?? []).filter((block) =>
      (!entry.type || !block.type || entry.type === block.type) && (!entry.chapter || entry.chapter === block.chapter));
    if (matches.length > 1 && !entry.type && !entry.chapter && entry.after < blocks.length) {
      const scoped = matches.filter((block) => block.scope === entry.scope);
      if (scoped.length) matches = scoped;
    }
    if (matches.length === 1) {
      matches[0].answers.push(entry.answer);
      matches[0].type ||= entry.type;
    } else if (matches.length > 1) {
      for (const block of matches) block.ambiguous.push(entry.answer);
    }
  }
  return blocks.map((block) => {
    const question = normalizeQuestion({ ...block, answer: block.answers[0] ?? '' });
    if (!block.answers.length && block.ambiguous.length) {
      return { ...question, answerIssue: '题号重复，答案表归属待确认', answerNote: [...new Set(block.ambiguous)].join(' / ') };
    }
    const alternatives = block.answers.map((answer) => answerKeys(answer, question.options, question.type).join(''));
    if (new Set(alternatives).size > 1) {
      return { ...question, answer: [], answerIssue: '不同位置的答案有冲突', answerNote: [...new Set(block.answers)].join(' / ') };
    }
    return question;
  });
}

function textQuestions(raw, source, skipped) {
  const blocks = [];
  const entries = [];
  const lines = raw.split(/\r?\n/u).map(tidyLine).filter((line) => line && !/^(?:\x60{3,}|~{3,})[\w-]*$/u.test(line));
  let scope = 0;
  let topic = '';
  let chapter = '';
  let type = '';
  let skipping = false;
  let sheet = null;
  let draft = null;
  let onExplanation = false;

  function flush() {
    if (draft?.stem && (draft.options.length || draft.type === 'judge' || (draft.type && draft.answers.length) ||
        (draft.number && draft.answers.some((answer) => truthValue(answer) !== undefined)))) blocks.push(draft);
    draft = null;
    onExplanation = false;
  }

  for (const [index, line] of lines.entries()) {
    const next = lines[index + 1] ?? '';
    const heading = line.replace(sectionPrefix, '');
    const label = heading.match(sheetHeading);
    const headingType = heading.match(typeTag) ?? heading.match(typeHeading);
    const chapterMatch = line.match(chapterHeading);
    const keys = sheet ? extractSheetKeys(line) : [];
    const lookAheadKeys = sheet || label ? extractSheetKeys(next) : [];
    if (label) {
      const tail = heading.slice(label[0].length);
      const tailKeys = extractSheetKeys(tail);
      const qualified = label[1] || /汇总|表|区|一览|key/iu.test(label[2]);
      const lookAheadHeading = !tail && (typeHeading.test(next.replace(sectionPrefix, '')) || chapterHeading.test(next));
      if (qualified || tailKeys.length || (!tail && (lookAheadKeys.length || lookAheadHeading))) {
        flush();
        sheet = { type: questionType(label[1]), chapter: '', scope, after: blocks.length, skip: Boolean(unsupportedType(label[1])) };
        if (!sheet.skip) entries.push(...tailKeys.map((entry) => ({ ...sheet, ...entry })));
        continue;
      }
    }
    if (sheet && keys.length) {
      if (!sheet.skip) entries.push(...keys.map((entry) => ({ ...sheet, ...entry })));
      continue;
    }
    if (sheet && (headingType || chapterMatch)) {
      const tail = headingType && extractSheetKeys(heading.slice(headingType[0].length).replace(/^[:：]\s*/u, ''));
      if (lookAheadKeys.length || tail?.length || (chapterMatch && typeHeading.test(next.replace(sectionPrefix, '')))) {
        if (headingType) sheet = { ...sheet, type: questionType(headingType[1]), skip: Boolean(unsupportedType(headingType[1])) };
        if (chapterMatch) sheet = { ...sheet, chapter: fold(chapterMatch[1].replace(sectionPrefix, '')) };
        if (tail?.length && !sheet.skip) entries.push(...tail.map((entry) => ({ ...sheet, ...entry })));
        continue;
      }
      sheet = null;
    }
    if (sheet) continue;

    const bodyAfterHeading = headingType && !label ? heading.slice(headingType[0].length).replace(/^[\s:：、.]+/u, '') : '';
    const taggedStem = typeTag.test(heading) && bodyAfterHeading && !/^[（(]/u.test(bodyAfterHeading);
    const numberedHeading = bodyAfterHeading && numberAtStart(bodyAfterHeading);
    if (headingType && !taggedStem && !numberedHeading) {
      flush();
      scope += 1;
      if (/^第\s*[一二三四五六七八九十百0-9０-９]+\s*部分/u.test(line)) topic = chapter = '';
      type = questionType(headingType[1]);
      const unsupported = unsupportedType(headingType[1]);
      noteSkipped(skipped, unsupported);
      skipping = Boolean(unsupported);
      continue;
    }
    if (chapterMatch) {
      flush();
      scope += 1;
      topic = line.replace(sectionPrefix, '');
      chapter = fold(chapterMatch[1].replace(sectionPrefix, ''));
      if (skipping) type = '';
      skipping = false;
      continue;
    }
    if (skipping && !taggedStem && !numberedHeading) continue;

    let numbered = numberedHeading || numberAtStart(line);
    if (!numberedHeading && numbered && draft?.options.length && /^[0-9０-９]+[.．][0-9０-９]/u.test(line) &&
        Number(numbered.number) !== Number(draft.number) + 1 && optionMarks(next).some((hit) => hit.start === 0 && hit.key !== 'A')) {
      numbered = null;
    }
    const body = numbered ? numbered.text : taggedStem ? bodyAfterHeading : line;
    const plainType = numbered ? body.match(typeHeading) : null;
    const bodyType = body.match(typeTag) ?? (plainType && /^\s*[:：]/u.test(body.slice(plainType[0].length)) ? plainType : null);
    const inlineType = bodyType ?? (taggedStem || numberedHeading ? headingType : null);
    if (inlineType && unsupportedType(inlineType[1])) {
      flush();
      noteSkipped(skipped, unsupportedType(inlineType[1]));
      continue;
    }
    const content = bodyType ? body.slice(bodyType[0].length).replace(/^\s*[:：]\s*/u, '') : body;
    const fields = separateFields(content);
    const nextUnnumbered = draft?.options.length >= 2 && !numbered && !taggedStem &&
      fields.text && !fields.answers.length && fields.explanation === undefined &&
      optionMarks(next).some((hit) => hit.start === 0 && hit.key === 'A') &&
      !optionMarks(fields.text).some((hit) => hit.start === 0);
    if (numbered || taggedStem || nextUnnumbered) flush();
    if (!draft) {
      if (!numbered && !taggedStem && (!fields.text || optionMarks(fields.text).some((hit) => hit.start === 0))) continue;
      draft = { stem: '', options: [], answers: [], ambiguous: [], explanation: '', number: numbered?.number ?? '',
        type: questionType(inlineType?.[1]) || type, source, topic, chapter, scope };
    }
    draft.answers.push(...fields.answers.filter(Boolean));
    if (fields.explanation !== undefined) {
      draft.explanation = fields.explanation;
      onExplanation = true;
    }
    if (!fields.text) continue;
    if (onExplanation && fields.explanation === undefined && !fields.answers.length) {
      draft.explanation = [draft.explanation, fields.text].filter(Boolean).join('\n');
      continue;
    }
    const key = draft.options.length ? CHOICES[CHOICES.indexOf(draft.options.at(-1).key) + 1] : 'A';
    const candidate = separateOptions(fields.text, key);
    const likelyStem = !draft.options.length && candidate.text && candidate.options.length === 1 &&
      !/[?？）):：]$/u.test(candidate.text) && !optionMarks(next).some((hit) => hit.start === 0 && hit.key === 'B');
    const split = (numbered && !draft.stem && !candidate.text) || likelyStem ? { text: fields.text, options: [] } : candidate;
    if (split.text) {
      if (draft.options.length) {
        const option = draft.options.at(-1);
        if (!draft.answers.length && /^[A-HＡ-Ｈ]+$/u.test(split.text)) draft.answers.push(split.text);
        else option.text += '\n' + split.text;
      } else {
        const inline = [...split.text.matchAll(markedAnswer)];
        if (inline.length === 1) {
          draft.answers.push(inline[0][1]);
          const at = inline[0].index;
          split.text = split.text.slice(0, at) + '（　）' + split.text.slice(at + inline[0][0].length);
        }
        draft.stem = [draft.stem, split.text].filter(Boolean).join('\n');
      }
    }
    draft.options.push(...split.options);
  }
  flush();
  return finishAnswers(blocks, entries);
}

const labelSet = {
  stem: /^(?:题干|题目|题干内容|题目内容|试题|试题内容|问题|问题内容|stem|question|questiontext|prompt)$/u,
  type: /^(?:题型|题目类型|题型名称|类型|type|kind|questiontype)$/u,
  answer: /^(?:答案|正确答案|参考答案|标准答案|answer|correctanswer|correctanswers|answerkeys)$/u,
  explanation: /^(?:解析|答案解析|参考解析|详解|explanation|analysis|rationale)$/u,
  topic: /^(?:章节|所属章节|分类|章|知识点|topic|chapter|category)$/u,
  number: /^(?:题号|序号|编号|no|number|questionnumber)$/u
};

const headerText = (cell) => fold(cell).replace(/[-_\uFEFF]/gu, '').replace(/\([^)]*\)$/u, '').replace(/:$/u, '');

function tableHeader(row) {
  const headers = row.map(headerText);
  if (!headers.some((label) => labelSet.stem.test(label))) return null;
  const indexes = Object.fromEntries(Object.entries(labelSet).map(([field, pattern]) =>
    [field, headers.findIndex((label) => pattern.test(label))]));
  const optionIndexes = [...CHOICES].map((key, index) =>
    headers.findIndex((label) => [key.toLowerCase(), '选项' + key.toLowerCase(), key.toLowerCase() + '选项',
      '选项' + (index + 1), 'option' + key.toLowerCase(), 'option' + (index + 1), key.toLowerCase() + '选项内容'].includes(label)));
  const combined = headers.findIndex((label) => /^(选项|所有选项|选项内容|options|choices)$/u.test(label));
  const strong = indexes.answer >= 0 || indexes.type >= 0 || combined >= 0 || optionIndexes.filter((at) => at >= 0).length >= 2;
  return { indexes, optionIndexes, combined, strong };
}

export function parseTable(rows, source = '', skipped, allowStemOnly = true) {
  const candidates = rows.slice(0, 40).map((row, index) => ({ header: tableHeader(row), index })).filter(({ header }) => header);
  const start = candidates.find(({ header }) => header.strong) ?? (allowStemOnly ? candidates[0] : undefined);
  if (!start) return [];
  let header = start.header;
  const questions = [];
  for (const row of rows.slice(start.index + 1)) {
    const repeated = tableHeader(row);
    if (repeated?.strong) {
      header = repeated;
      continue;
    }
    const { indexes, optionIndexes, combined } = header;
    const object = Object.fromEntries(Object.entries(indexes).map(([key, at]) => [key, row[at]]));
    if (!clean(object.stem) || labelSet.stem.test(headerText(object.stem))) continue;
    const unsupported = unsupportedType(object.type);
    if (unsupported) {
      noteSkipped(skipped, unsupported);
      continue;
    }
    object.options = combined >= 0 ? row[combined] : optionIndexes.map((at, index) => ({ key: CHOICES[index], text: row[at] }));
    questions.push(normalizeQuestion(object, source));
  }
  return questions;
}

export function isQuestionTable(rows) {
  return rows.slice(0, 40).some((row) => tableHeader(row)?.strong);
}

export function tableText(rows) {
  if (!isQuestionTable(rows)) return rows.map((row) => row.map(clean).join('\t')).join('\n');
  return rows.map((row) => '| ' + row.map((cell) => clean(cell).replace(/\|/gu, '\\|').replace(/\n/gu, '<br>')).join(' | ') + ' |').join('\n');
}

export function delimitedRows(raw, delimiter) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index];
    if (char === '"') {
      if (quoted && raw[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (quoted || cell === '') quoted = !quoted;
      else cell += char;
    } else if (!quoted && (char === delimiter || char === '\n' || char === '\r')) {
      row.push(cell);
      cell = '';
      if (char !== delimiter) {
        rows.push(row);
        row = [];
        if (char === '\r' && raw[index + 1] === '\n') index += 1;
      }
    } else cell += char;
  }
  if (quoted) throw new Error('表格文字的引号没有闭合，请检查文件后重试。');
  if (row.length || cell) rows.push([...row, cell]);
  return rows;
}

export function parseDelimited(raw, source = '', skipped, kind = '') {
  const sample = raw.split('\n', 41).join('\n');
  const declared = sample.match(/^\uFEFF?sep=([,;\t])\r?$/imu)?.[1];
  const order = kind === 'tsv' ? ['\t', ',', ';'] : [',', ';', '\t'];
  let best;
  let failure;
  for (const delimiter of declared ? [declared] : order) {
    if (!sample.includes(delimiter)) continue;
    let rows;
    try { rows = delimitedRows(raw, delimiter); }
    catch (error) { failure ??= error; continue; }
    if (isQuestionTable(rows)) return parseTable(rows, source, skipped, false);
    if (!best && kind && rows.some((row) => row.length > 1)) best = rows;
  }
  if (failure && kind && !best) throw failure;
  return best ? parseTable(best, source, skipped) : [];
}

export function parseJson(raw, source = '', skipped) {
  const value = typeof raw === 'string' ? JSON.parse(raw.replace(/^\uFEFF/u, '')) : raw;
  if (value?.format === 'tixu-backup') throw new Error('这是一份题序备份，请从「数据备份」恢复。');
  const items = Array.isArray(value) ? value : value?.questions ?? value?.items ?? value?.data?.questions ?? value?.data;
  if (!Array.isArray(items)) throw new Error('JSON 需要是题目数组，或包含 questions 数组。');
  const questions = [];
  for (const item of items) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const unsupported = unsupportedType(typeOf(item));
    if (unsupported) {
      noteSkipped(skipped, unsupported);
      continue;
    }
    const question = normalizeQuestion(item, source);
    if (question.stem || question.options.length) questions.push(question);
  }
  return questions;
}

export function parseText(raw, source = '', skipped) {
  const body = clean(raw).replace(/^\uFEFF/u, '')
    .replace(/^\x60{3,}(?:json|text|markdown|txt|csv|tsv)?\s*\n([\s\S]*?)\n\x60{3,}$/iu, '$1');
  if (!body) return [];
  if (/^[{[]/u.test(body)) {
    let json;
    try { json = JSON.parse(body); } catch { /* Text may begin with a bracketed type label. */ }
    if (json !== undefined) return parseJson(json, source, skipped);
  }

  const lines = body.split('\n');
  const questions = [];
  let from = 0;
  let hadTables = false;
  for (let at = 0; at < lines.length; at += 1) {
    if (!/^\s*\|.*\|/u.test(lines[at])) continue;
    const start = at;
    while (at + 1 < lines.length && /^\s*\|.*\|/u.test(lines[at + 1])) at += 1;
    const rows = lines.slice(start, at + 1)
      .map((line) => line.trim().slice(1).replace(/\|$/u, '').split(/(?<!\\)\|/u)
        .map((cell) => cell.replace(/\\\|/gu, '|').replace(/<br\s*\/?>/giu, '\n')))
      .filter((row) => !row.every((cell) => /^:?-+:?$/u.test(cell.trim())));
    if (!isQuestionTable(rows)) continue;
    hadTables = true;
    questions.push(...textQuestions(lines.slice(from, start).join('\n'), source, skipped));
    questions.push(...parseTable(rows, source, skipped, false));
    from = at + 1;
  }
  if (hadTables) return questions.concat(textQuestions(lines.slice(from).join('\n'), source, skipped));
  if (lines.slice(0, 5).some((line) => /[\t,;]/u.test(line) && /题(?:干|目)|question|stem|prompt/iu.test(line))) {
    let fromTable;
    try { fromTable = parseDelimited(body, source, skipped); } catch { /* Fall back to question text. */ }
    if (fromTable?.length) return fromTable;
  }
  return textQuestions(body, source, skipped);
}

export function decodeText(data) {
  const bytes = new Uint8Array(data);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  if (bytes.length % 2 === 0) {
    const sample = bytes.subarray(0, 512);
    const zeroes = [0, 0];
    for (let index = 0; index < sample.length; index += 1) if (sample[index] === 0) zeroes[index % 2] += 1;
    const minimum = Math.max(3, sample.length / 12);
    if (zeroes[1] >= minimum && zeroes[1] > zeroes[0] * 3) return new TextDecoder('utf-16le').decode(bytes);
    if (zeroes[0] >= minimum && zeroes[0] > zeroes[1] * 3) return new TextDecoder('utf-16be').decode(bytes);
  }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('gb18030').decode(bytes); }
}
