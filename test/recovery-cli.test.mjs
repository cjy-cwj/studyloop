import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleRecovery } from '../app/recovery-view.mjs';
import { recoveryPlan,compareBackups } from '../lib/recovery.mjs';
import { blankState, readState } from '../lib/store.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const json=x=>JSON.stringify(x);

test('the built-in example adds two practices without copying over the original lesson or answer',()=>{
  const {current,old}=sampleRecovery();
  const before=structuredClone(current);
  const plan=recoveryPlan(current,json(old));
  assert.deepEqual(plan.counts.add,{banks:1,media:0,marks:1,records:2});
  assert.equal(plan.conflicts.length,1);
  const next=structuredClone(current);
  plan.select({records:true}).apply(next);
  assert.equal(next.records.length,3);
  assert.equal(next.records[0].tries,1);
  assert.equal(next.records[0].hits,1);
  assert.equal(next.records[1].q.answer,'5');
  assert.deepEqual(next.marks,before.marks);
  assert.deepEqual(next.banks,before.banks);
  assert.deepEqual(readState(json(next)),next);
  assert.deepEqual(before,current);
});

test('comparing backups is directional, emits counts only and flags identical inputs',()=>{
  const {current,old}=sampleRecovery();
  const forward=JSON.parse(compareBackups(json(current),json(old),'json'));
  const reverse=JSON.parse(compareBackups(json(old),json(current),'json'));
  assert.equal(forward.counts.add.records,2);
  assert.equal(forward.canAddAll,true);
  assert.equal(forward.bankConflicts,1);
  assert.equal(reverse.counts.add.records,0);
  assert.equal(reverse.canAddAll,false);
  assert.match(compareBackups(json(old),json(old)),/没有可补入/);
  assert.doesNotMatch(json(forward),/周一|练习|10 \+ 2|42|token/);
  assert.throws(()=>compareBackups(json(current),json(old),'md'));
});

test('CLI / Skill compare synthetic backups without exposing file names, prompts, answers or paths',()=>{
  const dir=mkdtempSync(join(tmpdir(),'studyloop-review-'));
  const token='SENSITIVE-SYNTHETIC-MARKER';
  const a=join(dir,token+'-local.json'),b=join(dir,token+'-backup.json');
  const {current,old}=sampleRecovery();
  current.banks[0].name=old.banks[0].name=token;
  old.records[1].lastWrong=token;
  old.records[0].q.lesson=token;
  old.media.push({name:token+'.mp4',size:5234,modified:45,id:'m-'+'8'.repeat(64)});
  const local=json(current),other=json(old);
  writeFileSync(a,local,{flag:'wx'});
  writeFileSync(b,other,{flag:'wx'});
  try {
    for(const command of ['bin/studyloop.mjs','skills/studyloop/scripts/studyloop.mjs']){
      const run=(args,input='')=>{
        const result=spawnSync(process.execPath,[command,'--compare-backups',...args],
          {cwd:root,input,encoding:'utf8',timeout:15000});
        assert.ok(!result.stdout.includes(token)&&!result.stderr.includes(token));
        assert.ok(!result.stdout.includes(dir)&&!result.stderr.includes(dir));
        return result;
      };
      const text=run([a,b]);
      assert.equal(text.status,0,text.stderr);
      assert.match(text.stdout,/只读比较/);
      assert.equal(text.stdout.trim(),compareBackups(local,other));
      const result=run([a,'-','--format','json'],other);
      assert.equal(result.status,0,result.stderr);
      assert.equal(JSON.parse(result.stdout).counts.add.media,1);
      for(const args of [[a,b,'--answers','x'],[a,b,'--format','md'],[a,b,'--part','list'],['-','-'],[a],['-',b],[b,a+'.unknown']]){
        const bad=run(args,token);
        assert.equal(bad.status,1);
        assert.equal(bad.stdout,'');
      }
    }
    assert.equal(readFileSync(a,'utf8'),local);
    assert.equal(readFileSync(b,'utf8'),other);
    assert.equal(readdirSync(dir).length,2);
  } finally {
    unlinkSync(a);
    unlinkSync(b);
    rmdirSync(dir);
  }
});

test('only backup mode accepts study history larger than the 1 MiB exercise limit',()=>{
  const current=blankState();
  // A legitimate long history, not filler outside the schema.
  const example=sampleRecovery().old.records[0];
  current.records=Array.from({length:800},(_,i)=>({...example,q:{...example.q,question:i+' + 1',explanation:'x'.repeat(1250)}}));
  const raw=json(current);
  assert.ok(Buffer.byteLength(raw)>1024*1024);
  const result=JSON.parse(compareBackups(json(blankState()),raw,'json'));
  assert.equal(result.counts.add.records,800);
});
