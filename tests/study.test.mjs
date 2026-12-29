import test from 'node:test';
import assert from 'node:assert/strict';
import { combineMark, lastMistake, canShuffle, displayOptions, optionOrders, levelOf, recordAttempt, reviewDay, streakOf } from '../web/study.mjs';
import { answerState, coverage, examPool, paperScore, restorePaper } from '../web/exam.mjs';

const question = index => ({
  id:'q'+index, type:index < 15 ? 'single' : 'multiple', stem:'题目 '+index,
  options:['甲','乙','丙','丁'].map((text,i) => ({text,key:'ABCD'[i]})),
  answer:index < 15 ? ['B'] : ['A','C']
});

test('错题连对三次移出，答错重新计算，保留收藏', () => {
  const sample = {attempts:1, correct:0, needsReview:true, favorite:true};
  const time = new Date(2026,11,31,13).getTime();
  const first = recordAttempt(sample,true,time);
  const second = recordAttempt(first,true,time);
  const again = recordAttempt(second,false,time);
  const third = recordAttempt(second,true,time);
  assert.deepEqual([first,second,again,third].map(levelOf),['weak','weak','weak','mastered']);
  assert.deepEqual([first,second,again,third].map(reviewDay),['2027-01-01','2027-01-03','2026-12-31','']);
  assert.equal(again.streak,0);
  assert.equal(third.favorite,true);
  assert.equal(recordAttempt(third,false,time).needsReview,true);
});

test('保守继承旧版练习记录，保留旧错题', () => {
  assert.equal(levelOf(undefined),'unseen');
  assert.equal(levelOf({attempts:4,correct:4}),'mastered');
  assert.equal(levelOf({attempts:8,correct:7}),'learning');
  assert.equal(streakOf({attempts:8,correct:7,needsReview:true}),0);
});

test('随机选项使用原始键判分，回看与追加新题时保留顺序', () => {
  const q = question(16);
  const source = new Map([[q.id,{question:q}]]);
  const orders = optionOrders([q.id],source,items => [...items].reverse());
  const items = displayOptions(q,orders[q.id]);
  assert.equal(items.filter(item => q.answer.includes(item.key)).map(item => item.label).join(''),'BD');
  assert.equal(items[0].text,'丁');
  assert.deepEqual(q,question(16));
  assert.deepEqual(optionOrders([q.id],source,items => items,orders),orders);
  assert.deepEqual(displayOptions(q,'AAAA').map(item => item.label),[...'ABCD']);
});

test('依赖选项位置的题目、判断题与带选项指代的解析保持原序', () => {
  for (const text of ['以上均正确','A和B','Ｂ、Ｃ都行','前两项','上面三项都正确','上面的选项均不正确','上边的选项均正确','以上说法均不对','选项D不符合']) {
    const q = question(1);
    q.options[3].text = text;
    assert.equal(canShuffle(q),false,text);
  }
  assert.equal(canShuffle({...question(1),type:'judge'}),false);
  assert.equal(canShuffle({...question(1),explanation:'正确答案为 B 项'}),false);
});

test('模拟考覆盖按去重后的合格选择题计算，重复场次不叠加', () => {
  const questions = [question(1),question(2),question(16),{...question(1),id:'copy'}, {...question(4),answer:[]}];
  const log = {ids:['copy','q16'],round:10};
  const pool = examPool([{questions}],[log,log]);
  assert.deepEqual(coverage(pool),{single:{seen:1,total:2},multiple:{seen:1,total:1},seen:2,total:3});
});

test('历史试卷按快照还原并映射备份题号，拒绝不匹配的分数和损坏的选项', () => {
  const cards = Array.from({length:20},(_,i) => ({bank:{id:'b',title:'题库'},question:question(i)}));
  const ids = cards.map(row => row.question.id);
  const paper = {cards,ids,drafts:{q0:['B'],q15:['C','A']},orders:{q0:'DCBA'}};
  const record = {ids:ids.map(id => id+'x'),score:3,round:100,bankId:'b'};
  const owners = new Map(record.ids.map(id=>[id,'b']));
  const restored = restorePaper(paper,record,owners);
  assert.equal(restored.orders.q0x,'DCBA');
  assert.equal(restored.results.q15x.correct,true);
  assert.equal(restored.results.q1x.correct,false);
  assert.equal(restorePaper(paper,{...record,score:9},owners),null);
  assert.equal(restorePaper({...paper,orders:{q0:'AAAA'}},record,owners),null);
  assert.equal(restorePaper(undefined,record,owners),null);
});

test('空卷不增加覆盖，错选和漏选分别统计，未答保持零分', () => {
  const questions = Array.from({length:20},(_,i) => question(i));
  const ids = questions.map(q => q.id);
  const entries = new Map(questions.map(question => [question.id,{question}]));
  const blank = paperScore({ids,drafts:{}},entries);
  assert.equal(blank.score,0);
  assert.ok(Object.values(blank.results).every(result => answerState(result) === 'blank'));
  const emptyLog = {ids,answered:0,round:1};
  assert.equal(coverage(examPool([{questions}],[emptyLog])).seen,0);
  const drafts = {q0:['B'],q15:['A'],q16:['B','C'],q17:['C','A','D']};
  const {score,results} = paperScore({ids,drafts},entries);
  assert.equal(score,1);
  assert.deepEqual(['q0','q15','q16','q17','q19'].map(id => answerState(results[id])),
    ['right','partial','wrong','wrong','blank']);
  const log = {ids,answeredIds:Object.keys(drafts),round:2};
  assert.equal(coverage(examPool([{questions}],[emptyLog,log])).seen,4);
});

test('错题最近错误时间不随连对变化，重错后更新', () => {
  const initial = { attempts:0, correct:0 };
  const miss = recordAttempt(initial,false,100);
  const progress = recordAttempt(miss,true,200);
  assert.equal(lastMistake(progress),100);
  assert.equal(lastMistake(recordAttempt(progress,false,300)),300);
  assert.equal(progress.attempts-progress.correct,1);
});

test('合并学习记录不重复累加，覆盖与按修改日期选择互相独立', () => {
  const local = {attempts:2,correct:1,lastAt:10,updatedAt:50,favorite:true};
  const saved = {attempts:5,correct:4,lastAt:30,updatedAt:30,favorite:false};
  const merged = combineMark(local,saved,'merge');
  assert.equal(merged.attempts,5);
  assert.equal(merged.favorite,true);
  assert.deepEqual(combineMark(merged,saved,'merge'),merged);
  assert.equal(combineMark(local,saved,'newer'),local);
  assert.equal(combineMark(local,saved,'overwrite'),saved);
});
