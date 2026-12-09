import assert from 'node:assert/strict';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {conversationHistory,tutorMessages} from '../src/lib/ai/core/conversation.ts';
import {createReferenceShelf} from '../src/lib/ai/referenceShelf.ts';

const search = createReferenceShelf(fileURLToPath(new URL('../../', import.meta.url)));
test('a short follow-up stays in the learner’s own words, independent of subject', () => {
  for (const [topic,followup] of [['Poetry and meter','the answer?'],['Geometry','frm the begnning'],['Fiscal policy','why?']]) {
    assert.deepEqual(tutorMessages([{role:'user',content:topic},{role:'ai',content:'Consider two examples.'}],followup),[
      {role:'user',content:topic},{role:'assistant',content:'Consider two examples.'},{role:'user',content:followup}]);
  }
});
test('a long answer keeps its final equation and the following turn is not duplicated', () => {
  const turns=tutorMessages([{role:'user',content:'derive it'},{role:'assistant',content:'Setup\n'+'x'.repeat(7100)+'\nTherefore y=67.'}],'which term?');
  assert.equal(turns.length,3);
  assert.ok(turns[1].content.startsWith('Setup'));
  assert.ok(turns[1].content.endsWith('Therefore y=67.'));
  assert.ok(turns[1].content.length <= 6000);
});
test('reject privileged, malformed and orphaned turns; bound history', () => {
  assert.deepEqual(conversationHistory([null,{role:'system',content:'not allowed'},{role:'assistant',content:'orphan'},{role:'user',content:42}]),[]);
  const past=Array.from({length:48},(_,i)=>({role:i%2?'ai':'user',content:String(i)+' '.repeat(1000)+'Z'.repeat(4500)}));
  const turns=conversationHistory(past);
  assert.equal(turns[0].role,'user');
  assert.ok(turns.at(-1).content.startsWith('47'));
  assert.ok(turns.reduce((n,t)=>n+t.content.length,0)<=16000);
});
test('title matching tolerates spelling errors without a per-topic dictionary', async () => {
  for (const [query,title] of [['trignometry',/trigonometry/i],['syllogsm',/syllogism/i]]) {
    const docs=await search(query);
    assert.match(docs[0].title,title);
    assert.ok(docs.every(d=>d.path.startsWith('books/')&&d.content.length>40));
  }
});
test('switching from an exam to a new subject does not carry exam evidence forward',async () => {
  assert.match((await search('IBPS PO'))[0].path,/syllabus_db\/Banking\/.*IBPS_PO/);
  assert.ok((await search('photosynthesis')).every(d=>!d.path.includes('IBPS')));
  assert.deepEqual(await search('xyzzzzzz'),[]);
  assert.deepEqual(await search('what about that?'),[]);
});

test('provider receives authentic role sequence and learner-selected model; no external call', async t => {
  const {MultiTierModelGateway} = await import('../src/lib/ai/core/gateway.ts');
  const original=process.env.OPENCODE_ZEN_API_KEY;
  try {
    process.env.OPENCODE_ZEN_API_KEY='unit-test-placeholder';
    let payload;
    t.mock.method(globalThis,'fetch',async (url, options)=>{
      assert.equal(new URL(url).hostname,'opencode.ai');
      payload=JSON.parse(options.body);
      return Response.json({choices:[{message:{content:'test reply'}}]});
    });
    const messages=tutorMessages([{role:'user',content:'poetry'},{role:'ai',content:'one line'}],'the answer?');
    const reply=await MultiTierModelGateway.getInstance().executeChat(messages,'Act as a tutor.','mimo-v2.5-free');
    assert.equal(reply.text,'test reply');
    assert.deepEqual(payload.messages.slice(1),messages);
    assert.equal(payload.model,'mimo-v2.5-free');
  } finally {
    if (original === undefined) delete process.env.OPENCODE_ZEN_API_KEY;
    else process.env.OPENCODE_ZEN_API_KEY=original;
  }
});
