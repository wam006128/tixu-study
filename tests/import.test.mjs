import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { answerSignature, decodeText, fingerprint, parseDelimited, parseJson, parseTable, parseText, problems, tableText } from '../web/parse.mjs';

test('全角题号、括号选项、括号答案和解析各自归位', () => {
  const items = parseText(`单项选择题（共 2 题）
１．选出第二项。
（A）甲
（B）乙
答案：（B）
解析：为什么选乙？
２、选第一项。
A．甲 B．乙
【答案】A`);
  assert.deepEqual(items.map((item) => [item.number, item.type, item.answer.join('')]), [
    ['1', 'single', 'B'], ['2', 'single', 'A']
  ]);
  assert.equal(items[0].explanation, '为什么选乙？');
  assert.deepEqual(items[0].options.map((option) => option.text), ['甲', '乙']);
});

test('判断题保留原选项顺序并按语义映射答案', () => {
  const items = parseText(`一、判断题
1. 这是正确的说法。
A. 错误
B. 正确
答案：对
2. 这句话也是对的（√）。
3. 这句话是错的（×）。`);
  assert.deepEqual(items.map((item) => [item.type, item.answer.join('')]), [
    ['judge', 'B'], ['judge', 'A'], ['judge', 'B']
  ]);
  assert.deepEqual(items[0].options.map((option) => option.text), ['错误', '正确']);
});

test('答案表按题型对应重号，未分组的重号留待校对', () => {
  const questions = `一、单选题
1. 第一题？
A. 甲 B. 乙
二、多选题
1. 第二题？
A. 甲 B. 乙 C. 丙`;
  const grouped = parseText(questions + '\n参考答案\n一、单选题\n１. B\n二、多选题\n１. AC');
  assert.deepEqual(grouped.map((item) => item.answer.join('')), ['B', 'AC']);
  assert.ok(grouped.every((item) => !problems(item).length));
  const ambiguous = parseText(questions + '\n参考答案汇总：1. B');
  assert.ok(ambiguous.every((item) => !item.answer.length && /题号重复/u.test(item.answerIssue)));
});

test('按章节对应答案表并识别连续题号的答案串', () => {
  const questions = parseText(`第一章 基础
1. 选甲？
A. 甲 B. 乙
第二章 练习
1. 选乙？
A. 甲 B. 乙
2. 还是选乙？
A. 甲 B. 乙
参考答案
第一章
1.A
第二章
1–2：BB`);
  assert.deepEqual(questions.map((item) => item.answer.join('')), ['A', 'B', 'B']);
});

test('主观题之后的客观题答案表仍可匹配，简答答案不会串题', () => {
  const skipped = new Set();
  const items = parseText(`一、单选题
1. 第一题？
A. 甲 B. 乙
二、多选题
1. 第二题？
A. 甲 B. 乙 C. 丙
三、简答题
1. 请解释原因。
参考答案及解析
一、简答题
1. C
二、多选题
1. AC
三、单选题
1. B`, '', skipped);
  assert.deepEqual(items.map((item) => item.answer.join('')), ['B', 'AC']);
  assert.deepEqual([...skipped], ['简答题']);
});

test('选项续行开头的数值保留为选项内容', () => {
  const [item] = parseText(`1. 哪个数是近似值？
A. 圆周率约为
3.14
B. 2
答案：A`);
  assert.equal(item.options[0].text, '圆周率约为\n3.14');
  assert.deepEqual(item.answer, ['A']);
});

test('同一题答案来源冲突时不会进入可练习状态', () => {
  const [question] = parseText('1. 哪项对？（A）\nA. 甲 B. 乙\n参考答案：B');
  assert.deepEqual(question.answer, []);
  assert.match(question.answerIssue, /冲突/u);
  assert.match(question.answerNote, /A/u);
  assert.match(question.answerNote, /B/u);
  assert.equal(problems(question).length, 1);
});

test('解析里的问号不会切题，随后无题号的题目仍能识别', () => {
  const items = parseText(`第一个问题？
A. 甲
B. 乙
答案：A
解析：为什么？
这里保留说明。
第二道题是哪项？
A. 丙
B. 丁
答案：B`);
  assert.deepEqual(items.map((item) => item.answer.join('')), ['A', 'B']);
  assert.equal(items[0].explanation, '为什么？\n这里保留说明。');
});

test('章节中的填空和带标签的简答可单独提示', () => {
  const skipped = new Set();
  const result = parseText(`第一部分 填空题
1. 填 。
第二部分 选择题
1.【多选题】选两个。
A. 甲 B. 乙 C. 丙
答案：AC
2.简答题：解释为什么？
参考答案：从略。`, '合成样本', skipped);
  assert.deepEqual([...skipped], ['填空题', '简答题']);
  assert.equal(result.length, 1);
  assert.equal(result[0].type, 'multiple');
  assert.deepEqual(result[0].answer, ['A', 'C']);
});

test('表格说明和重复表头不会作为题目，合并选项可展开', () => {
  const rows = [
    ['题目'],
    ['问题内容', '选项内容', '正确答案（字母）', '题型名称'],
    ['选后两项', 'A. 甲；B. 乙；C. 丙', 'B 和 C', '多项选择'],
    ['题干', '选项1', '选项2', '答案'],
    ['选第二项', '甲', '乙', 'B']
  ];
  const items = parseTable(rows);
  assert.deepEqual(items.map((item) => [item.stem, item.answer.join('')]), [['选后两项', 'BC'], ['选第二项', 'B']]);
  assert.deepEqual(items[0].options.map((item) => item.text), ['甲', '乙', '丙']);
  assert.deepEqual(parseText(tableText(rows)), items);
});

test('半角分号 CSV、带引号换行 TSV 和无 BOM UTF-16 文本', () => {
  const csv = 'sep=;\n题干;A;B;答案\n"甲;乙";左;右;B\n';
  assert.equal(parseDelimited(csv, '', new Set(), 'csv')[0].stem, '甲;乙');
  const tsv = '题干\t选项A\t选项B\t答案\n"题干第一行\n题干第二行"\t甲\t乙\tB\n';
  const decoded = decodeText(Buffer.from(tsv, 'utf16le'));
  assert.equal(decoded, tsv);
  assert.equal(parseDelimited(decoded, '', new Set(), 'tsv')[0].stem, '题干第一行\n题干第二行');
  assert.throws(() => parseDelimited('题干,A,B,答案\n"未结束,甲,乙,A', '', new Set(), 'csv'), /引号没有闭合/u);
});

test('Markdown 表格和普通题混用时保留顺序与题目', () => {
  const result = parseText(`1. 表格之前（B）
A. 甲 B. 乙

| 题干 | A | B | 答案 |
| --- | --- | --- | --- |
| 表格内 | 甲\\|乙 | 丙 | A |

2. 表格之后（A）
A. 甲
B. 乙`);
  assert.equal(result.length, 3);
  assert.deepEqual(result.map((item) => item.answer.join('')), ['B', 'A', 'A']);
  assert.equal(result[1].options[0].text, '甲|乙');
});

test('JSON 支持常见字段别名，遇到不完整的多答案保持待校对', () => {
  const skipped = new Set();
  const items = parseJson({ data: { questions: [
    { question_text: '测试别名', choices: [{ label: 'A', value: '甲', isCorrect: true }, { label: 'B', value: '乙' }] },
    { 题目: '半个可识别答案', 选项: ['A 类', 'B 类'], 答案: ['A', '未标明'] },
    { 题目: '这是判断题', 答案: false },
    { question: '说明原因', question_type: 'short_answer', answer: '从略' }
  ] } }, '', skipped);
  assert.deepEqual(items.map((item) => [item.type, item.answer.join('')]), [['single', 'A'], ['single', ''], ['judge', 'B']]);
  assert.equal(items[1].options[0].text, 'A 类');
  assert.deepEqual([...skipped], ['简答题']);
  assert.throws(() => parseJson({ format: 'tixu-backup' }), /数据备份/u);
});

test('重复题比较选项含义，选项换序后答案仍可相同', () => {
  const [left, right, wrong] = parseJson([
    { stem: '哪项正确？', options: ['甲', '乙'], answer: 'A' },
    { stem: '哪项正确？', options: ['乙', '甲'], answer: 'B' },
    { stem: '哪项正确？', options: ['乙', '甲'], answer: 'A' }
  ]);
  assert.equal(fingerprint(left), fingerprint(right));
  assert.equal(answerSignature(left), answerSignature(right));
  assert.notEqual(answerSignature(left), answerSignature(wrong));
});

test('示例题库包含三种可练题型', () => {
  const { questions } = JSON.parse(readFileSync(new URL('../web/data/demo.json', import.meta.url), 'utf8'));
  assert.deepEqual([...new Set(questions.map((item) => item.type))].sort(), ['judge', 'multiple', 'single']);
  assert.ok(questions.every((item) => problems(item).length === 0));
});
