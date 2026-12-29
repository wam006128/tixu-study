import test from 'node:test';
import assert from 'node:assert/strict';
import { completionCounts, monthStart, remainingPlan, addDays, assignment, dayCount, dailyWork, localDay, planKey, quota, readyIds, selectedDay } from '../web/plan.mjs';

test('按日历天分配，含起止日期，跨月和闰日不丢题', () => {
  const plan = { start: '2028-02-27', end: '2028-03-04', ids: Array.from({ length:183 }, (_, n) => n) };
  assert.equal(dayCount(plan.start, plan.end), 7);
  const work = Array.from({length: 7}, (_, i) => assignment(plan, i));
  assert.deepEqual(work.map((row) => row.length), [27, 26, 26, 26, 26, 26, 26]);
  assert.deepEqual(work.flat(), plan.ids);
  assert.equal(addDays(plan.start, 2), '2028-02-29');
  assert.equal(addDays('2027-12-31', 1), '2028-01-01');
  assert.equal(selectedDay(plan, '2028-02-26'), 0);
  assert.equal(selectedDay(plan, '2028-03-30'), 6);
  assert.equal(localDay(new Date(2027, 2, 1, 0, 5)), '2027-03-01');
});

test('可用天数多于题数、只有一天、无效日期和颠倒的日期范围', () => {
  const plan = { ids:['a','b'], start:'2027-01-01', end:'2027-01-04' };
  assert.deepEqual([0,1,2,3].map((i)=>assignment(plan,i)), [['a'],['b'],[],[]]);
  assert.deepEqual(assignment({...plan,end:plan.start}, 0), ['a','b']);
  assert.deepEqual(assignment(plan, -1), []);
  assert.deepEqual(assignment(plan, 4), []);
  assert.equal(dayCount('2027-02-29', '2027-03-03'), 0);
  assert.equal(dayCount('2027-02-10', '2027-02-09'), 0);
  assert.equal(dayCount('invalid', '2027-02-09'), 0);
  assert.equal(addDays('9999-12-31', 1), '');
  assert.match(quota(14, 7), /每天 2 题/u);
});

test('总计划与各题库独立，重复练习不重复计算，待校对和已删除的题不可练', () => {
  const question = { type:'single', stem:'测试题', options:[{key:'A',text:'甲'},{key:'B',text:'乙'}], answer:['B'] };
  const state = {
    byQuestion:new Map([
      ['q1',{bank:{id:'a'},question}], ['q2',{bank:{id:'a'},question}],
      ['q3',{bank:{id:'b'},question}], ['q4',{bank:{id:'a'},question:{...question,answer:[]}}]
    ]),
    marks:new Map([['q1',{attempts:9,lastAt:15}],['q2',{attempts:2,lastAt:9}]])
  };
  assert.notEqual(planKey(),planKey('a'));
  assert.deepEqual(readyIds(state,'a'), ['q1','q2']);
  assert.deepEqual(readyIds(state,''), ['q1','q2','q3']);
  const plan = { bankId:'a', ids:['q1','q2','q3','q4','deleted'], createdAt:10, start:'2027-01-01', end:'2027-01-01' };
  assert.deepEqual(dailyWork(plan,0,state),{ids:['q1','q2'],pending:['q2'],done:1});
  state.marks.get('q2').lastAt = 18;
  assert.equal(dailyWork(plan,0,state).done,2);
});

test('日程只统计本轮提交，提前练和漏刷后按剩余天数重排', () => {
  const question = { type:'single', stem:'测试题', options:[{key:'A',text:'甲'},{key:'B',text:'乙'}], answer:['B'] };
  const ids = Array.from({length:12},(_,i) => 'q'+i);
  const bank = {id:'a'};
  const state = { byQuestion:new Map(ids.map(id => [id,{bank,question}])), marks:new Map([['q6',{lastAt:50}]]) };
  const plan = { bankId:'a', start:'2026-12-20', end:'2026-12-23', ids, createdAt:10, done:['q0','q4'] };
  const left = remainingPlan(plan,state,'2026-12-22');
  assert.equal(left.days,2);
  assert.equal(left.ids.length,10);
  assert.ok(left.ids.includes('q6'));
  const next = {...plan,anchor:left.start,ids:left.ids,history:{q0:plan.start,q4:plan.start}};
  assert.equal(dailyWork(next,0,state).done,2);
  assert.equal(dailyWork(next,2,state).ids.length,5);
  assert.equal(dailyWork(next,3,state).ids.length,5);
  assert.equal(remainingPlan(next,state,'2026-12-25').days,1);
});

test('完成日历接续旧版历史，同日去重，跨天重复与不同计划独立计数', () => {
  const plan = {history:{a:'2028-02-29',b:'2028-02-29'}};
  const days = [
    {bankId:'x',day:'2028-02-29',ids:['a','c']},
    {bankId:'x',day:'2028-03-01',ids:['a']},
    {bankId:'y',day:'2028-02-29',ids:['d']}
  ];
  assert.deepEqual([...completionCounts(days,plan,'x')],[['2028-02-29',3],['2028-03-01',1]]);
  assert.equal(monthStart('2026-12',1),'2027-01-01');
  assert.equal(monthStart('2028-03',-1),'2028-02-01');
});
