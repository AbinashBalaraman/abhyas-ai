import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {grade,makeAttempt,questions,skills,skillIds,suggestedFocus,submit,parseAttempt} from '../src/lib/practice/engine.ts';

function recompute(q) {
 const values=q.prompt.match(/\d+/g).map(Number);
 switch(q.skill){
   case 'percentage':return values[0]*values[1]/100;
   case 'profit':return values[0]*(100+values[1])/100;
   case 'speed':return values[0]*values[1]/60;
   case 'ratio':return values[2]*values[0]/(values[0]+values[1]);
   case 'mean':return values[0]*values[1]-values[2];
 }
}
test('500 mixed sets: unique choices, independently recomputed answers, chapter handoff',()=>{
 for(let seed=0;seed<500;seed++){
   const items=questions(seed,null);assert.deepEqual(new Set(items.map(q=>q.skill)),new Set(skillIds));
   for(const q of items){
    assert.equal(new Set(q.options).size,4);
    assert.equal(q.answer,recompute(q));
    assert.ok(q.options.includes(q.answer));
    assert.ok(q.options.every(n=>n>=0&&Number.isInteger(n)));
    assert.ok(q.explanation.length>20);
   }
 }
 for(const s of skillIds){assert.ok(fs.existsSync(new URL('../../books/'+skills[s].chapter+'.md',import.meta.url)));assert.ok(fs.existsSync(new URL('../../books/_practice_sets/'+skills[s].worksheet,import.meta.url)));}
});
test('resume reproduces a set; repeated or invalid submissions cannot alter past grades',()=>{
 let a=makeAttempt(578,'ratio',1000);
 const qs=questions(a.seed,a.focus);
 assert.ok(qs.every(q=>q.skill==='ratio'));
 assert.equal(submit(a,2,10,1050),a);assert.equal(submit(a,0,1e9,1050),a);
 for(let i=0;i<5;i++){
   const n=submit(a,i,i?qs[i].answer:qs[i].options.find(v=>v!==qs[i].answer),1050+i);
   assert.deepEqual(parseAttempt(JSON.parse(JSON.stringify(n))),n);
   assert.equal(submit(n,i,qs[i].answer,1050+i),n);a=n;
 }
 assert.equal(grade(a).filter(q=>q.correct).length,4);
 assert.equal(submit(a,5,0,2000),a);
});
test('discard malformed or corrupt persisted attempts',()=>{
 for(const x of [null,[],{}, {seed:-1,focus:null,started:1,answers:[]},{seed:1,focus:'unknown',started:1,answers:[]},
   {seed:1,focus:null,started:1,answers:[999999]},{seed:1,focus:null,started:1,answers:Array(6).fill(1)}]) assert.equal(parseAttempt(x),null);
});

test('planner recommendations use collected answers, age out repaired skills and ignore incomplete sets',()=>{
  function completed(seed,focus,correct){
    let a=makeAttempt(seed,focus,1000+seed);
    questions(seed,focus).forEach((q,i)=>{a=submit(a,i,correct.includes(i)?q.answer:q.options.find(v=>v!==q.answer),2000+seed);});
    return a;
  }
  assert.deepEqual(suggestedFocus([]),[]);
  const missed=completed(1,'ratio',[0]);
  assert.deepEqual(suggestedFocus([missed]),[{skill:'ratio',missed:4,tried:5}]);
  assert.deepEqual(suggestedFocus([missed,makeAttempt(2,'profit',100)]),suggestedFocus([missed]));
  assert.deepEqual(suggestedFocus([missed,completed(3,'ratio',[0,1,2,3,4])]),[]);
  assert.deepEqual(suggestedFocus([completed(4,'ratio',[0,1,2,3])]),[]);
});
