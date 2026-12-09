// Run against a fresh local production build. No DB, API key or remote calls.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:net';

test('chat page, offline books + syllabi, same-session recall and isolated new chat', {timeout:45000}, async () => {
  const probe=createServer();
  probe.listen(0,'127.0.0.1');
  await once(probe,'listening');
  const {port}=probe.address();
  await new Promise(resolve=>probe.close(resolve));
  const base='http://127.0.0.1:'+port;
  const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{
    env:{...process.env,DATABASE_URL:'',GEMINI_API_KEY:'',OPENCODE_ZEN_API_KEY:'',OPENAI_API_KEY:'',NEXT_TELEMETRY_DISABLED:'1'},
    stdio:['ignore','pipe','pipe']
  });
  let output='';
  server.stdout.on('data',d=>{output=(output+String(d)).slice(-4000)});
  server.stderr.on('data',d=>{output=(output+String(d)).slice(-4000)});
  const done=once(server,'exit');
  try {
    let page;
    for(let i=0;i<100 && !page;i++) {
      assert.equal(server.exitCode,null,output);
      page=await fetch(base+'/chat').catch(()=>null);
      if (!page) await sleep(100);
    }
    assert.equal(page?.status,200,output);
    assert.match(await page.text(),/Ask Tutor/);
    assert.match(await (await fetch(base+'/practice')).text(),/Five questions/);
    assert.equal((await fetch(base+'/api/progress')).status,410);
    const id='Quantitative_Aptitude/02_Percentage';
    const chapter=await (await fetch(base+'/api/chapters/'+encodeURIComponent(id))).json();
    assert.match(chapter.content,/percent/i);
    const localPlan=await (await fetch(base+'/api/study-plan',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({examType:'SSC CGL',minutes:30,weakAreas:'Ratios'})})).json();
    assert.equal(localPlan.mode,'local');assert.match(localPlan.plan,/30 minutes/);assert.match(localPlan.plan,/Ratios/);
    assert.equal((await fetch(base+'/api/study-plan',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({examType:'SSC CGL',minutes:0})})).status,400);
    const sessionId=randomUUID();
    const ask=body=>fetch(base+'/api/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await ask({question:'hello'})).status,400);
    assert.equal((await ask({sessionId,question:{bad:'type'}})).status,400);
    assert.equal((await ask({sessionId,question:'x'.repeat(6001)})).status,400);
    assert.equal((await fetch(base+'/api/chat')).status,400);
    const first=await ask({sessionId,question:'trignometry'});
    assert.equal(first.status,200);
    const a=await first.json();
    assert.match(a.response,/unavailable/i);
    assert.match(a.sources[0].path,/Trigonometry/);
    const second=await ask({sessionId,question:'IBPS PO'});
    assert.match((await second.json()).sources[0].path,/syllabus_db\/Banking\/.*IBPS_PO/);
    const third=await ask({sessionId,question:'xyzzzzzz'});
    const b=await third.json();
    assert.deepEqual(b.sources,[]);
    assert.equal(b.rag_used,false);
    const history=async id=>(await (await fetch(base+'/api/chat?sessionId='+id)).json()).history;
    assert.deepEqual(await history(randomUUID()),[]);
    assert.deepEqual((await history(sessionId)).map(t=>t.role),['user','ai','user','ai','user','ai']);
  } finally {
    server.kill();
    await done;
  }
});
