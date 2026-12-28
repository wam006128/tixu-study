import test from 'node:test';
import assert from 'node:assert/strict';
import { drawExam, examPool, fullStreak, verdict, paperScore } from '../web/exam.mjs';

const make = (amount,type) => Array.from({length:amount}, (_,i)=>({
  id:type+'-'+i, stem:type+' 第 '+i+' 题', type,
  options:[{key:'A',text:'甲'},{key:'B',text:'乙'},{key:'C',text:'丙'}],
  answer:type==='multiple'?['A','C']:['A']
}));
const bank = {id:'set1',questions:[...make(30,'single'),...make(10,'multiple')]};
const byId = new Map(bank.questions.map(question => [question.id, {question}]));
const fixed = items => items.slice();

test('按指定比例，过滤无效题、判断和重复题，不足时拒绝组卷',()=>{
  const second = {id:'set2',questions:[...make(1,'judge'),{...bank.questions[0],id:'copy'}, {...bank.questions[1],answer:[]}]};
  const pool=examPool([bank,second],[]);
  assert.deepEqual([pool.single.length,pool.multiple.length],[30,10]);
  assert.throws(()=>drawExam(examPool([bank,second],[],second.id),fixed));
  assert.throws(()=>drawExam({...pool,multiple:pool.multiple.slice(0,4)},fixed));
});

test('覆盖两套题后才开始重复，均衡抽取且同卷去重',()=>{
  const records=[];
  const counts=new Map();
  for(let i=0;i<6;i++) {
    const ids=drawExam(examPool([bank],records),fixed);
    assert.equal(new Set(ids).size,20);
    assert.ok(ids.slice(0,15).every(id=>byId.get(id).question.type==='single'));
    assert.ok(ids.slice(15).every(id=>byId.get(id).question.type==='multiple'));
    if(i) assert.ok(!ids.some(id=>records.at(-1).ids.includes(id)));
    records.push({round:i+1,ids});
    for(const id of ids) counts.set(id,(counts.get(id)??0)+1);
  }
  assert.deepEqual([...counts.values()],Array(40).fill(3));
});

test('漏选、错选、超选和空白均为零分，选择顺序无关',()=>{
  const ids=drawExam(examPool([bank],[]),fixed);
  const drafts=Object.fromEntries(ids.map((id,i)=>[id,i<15?['A']:['C','A']]));
  const score=()=>paperScore({ids,drafts},byId).score;
  assert.equal(score(),25);
  drafts[ids[15]]=['A'];
  drafts[ids[16]]=['A','C','B'];
  drafts[ids[17]]=['A','B'];
  delete drafts[ids[18]];
  drafts[ids[0]]=['B'];
  assert.equal(score(),16);
  assert.throws(()=>paperScore({ids:ids.slice(1),drafts},byId));
});

test('分数分界包含 15 和 20，连续五轮通过才能达标',()=>{
  assert.deepEqual([0,14,15,20,21,24,25].map(verdict),['勤加练习','勤加练习','勉勉强强','勉勉强强','可惜','可惜','通过']);
  const streak=(...scores)=>fullStreak(scores.map(score=>({score})));
  assert.equal(streak(25,25,25,25,25),5);
  assert.equal(streak(25,25,25,25,24,25),1);
});
