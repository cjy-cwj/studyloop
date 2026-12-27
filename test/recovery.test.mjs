import test from 'node:test';
import assert from 'node:assert/strict';
import { blankState, createStore, readState, MAX_STATE } from '../lib/store.mjs';
import { recoveryPlan, readBackupFile } from '../lib/recovery.mjs';
import { mediaEntry, recordPosition } from '../lib/queue.mjs';
import { validateBank } from '../lib/questions.mjs';
import { newPractice, respond, saveResponse, stats } from '../lib/session.mjs';

const all={banks:true,records:true,media:true};
const question=(name,answer='一',lesson='')=>validateBank([{question:name,answer,lesson}])[0];
const bank=(i,name='练习'+i,body='词语'+i)=>({id:'b-'+i,name,questions:[question(body)]});
const media=(i,name='课'+i+'.wav')=>({id:'m-'+i.toString(16).padStart(64,'0'),name,size:900,modified:1234});
const raw=o=>JSON.stringify(o);
function answer(s,q,value,token='x',time=1) {
  saveResponse(s.records,respond(newPractice([q],token),value),time);
}
function fixtures(){
  const local=blankState(),other=blankState();
  local.banks.push(bank(1,'常用词'),bank(2,'古诗'));
  other.banks.push(bank(1,'常用词'),bank(3,'古诗','不同的题'),bank(4,'字音'));
  local.media.push(media(1),media(2));
  other.media.push(media(1),media(2),media(3));
  recordPosition(local,'s1',4,21);
  recordPosition(other,'s1',17,21);
  recordPosition(other,media(2).id,9,60);
  recordPosition(other,media(3).id,60,60,true);
  answer(local,question('相同题目'),'二');
  answer(other,question('相同题目'),'一','newer',10000);
  answer(other,question('新题'),'三');
  local.settings.rate=1.5;
  local.settings.follow='stop';
  local.current.bank='b-2';
  local.current.local=media(1).id;
  local.current.shelf='local';
  other.current.bank='b-4';
  return {local,other};
}
function storageOf(initial) {
  return {saved:raw(initial),writes:0,
    getItem(){return this.saved;},
    setItem(key,value){if(this.full) throw Error('quota');this.saved=value;this.writes++;}
  };
}

test('preview and selection do not write; adding missing items preserves local choices, answers, marks and file metadata',()=>{
  const {local,other}=fixtures();
  const disk=storageOf(local),db=createStore(disk);
  const plan=recoveryPlan(db.get(),raw(other));
  assert.deepEqual(plan.counts.local,{media:2,marks:1,banks:2,records:1});
  assert.deepEqual(plan.counts.backup,{media:3,marks:3,banks:3,records:2});
  assert.deepEqual(plan.counts.add,{media:1,marks:2,banks:1,records:1});
  assert.deepEqual(plan.conflicts,['古诗']);
  const choice=plan.select(all);
  assert.equal(choice.problem,'');
  assert.equal(disk.writes,0);
  assert.deepEqual(db.get(),local);
  assert.equal(db.change(choice.apply),true);
  assert.equal(disk.writes,1);
  const restored=readState(disk.saved);
  assert.deepEqual(restored,db.get());
  assert.deepEqual(restored.current,local.current);
  assert.deepEqual(restored.settings,local.settings);
  assert.deepEqual(restored.records,[...local.records,other.records[1]]);
  assert.equal(stats(restored.records).answers,2);
  assert.deepEqual(restored.banks,[...local.banks,other.banks[2]]);
  assert.deepEqual(restored.marks.s1,local.marks.s1);
  assert.deepEqual(restored.marks[media(3).id],{position:60,duration:60,complete:true});
  assert.equal(restored.rev,1);
  const again=recoveryPlan(db.get(),raw(other)).select(all);
  assert.match(again.problem,/没有可补入/);
  assert.throws(()=>db.change(again.apply),/没有可补入/);
  assert.equal(disk.writes,1);
  assert.deepEqual(db.get(),restored);
});

test('all combinations respect selection, even when lesson marks arrive before any external audio',()=>{
  const {local,other}=fixtures();
  for(let flags=0;flags<8;flags++){
    const values={media:Boolean(flags&1),banks:Boolean(flags&2),records:Boolean(flags&4)};
    const current=structuredClone(local);
    const choice=recoveryPlan(current,raw(other)).select(values);
    if(!flags){assert.throws(()=>choice.apply(current));continue;}
    choice.apply(current);
    assert.deepEqual(readState(raw(current)),current);
    assert.equal(current.media.length,values.media?3:2);
    assert.equal(Object.keys(current.marks).length,values.media?3:1);
    assert.equal(current.banks.length,values.banks?3:2);
    assert.equal(current.records.length,values.records?2:1);
    assert.deepEqual(current.current,local.current);
  }
  const broken=recoveryPlan(local,raw(other)).select({media:1,records:'false',banks:null});
  assert.throws(()=>broken.apply(local),/没有可补入/);
  const state=blankState();
  recordPosition(state,'s2',1,22);
  assert.equal(recoveryPlan(blankState(),raw(state)).select({media:true}).add.marks,1);
});

test('no orphan mark on mismatched media metadata; a matching name alone does not merge two files',async()=>{
  const a=await mediaEntry(new File(['aaa'],'lecture.wav',{lastModified:1234}));
  const b=await mediaEntry(new File(['bbb'],'lecture.wav',{lastModified:1234}));
  const local=blankState(),other=blankState();
  local.media.push(a);
  other.media.push({...a,modified:999},b);
  recordPosition(other,a.id,10,60);
  recordPosition(other,b.id,33,60);
  const plan=recoveryPlan(local,raw(other));
  assert.equal(plan.blockedMedia,1);
  plan.select(all).apply(local);
  assert.deepEqual(local.media,[a,b]);
  assert.equal(local.marks[a.id],undefined);
  assert.equal(local.marks[b.id].position,33);
  assert.deepEqual(readState(raw(local)),local);
});

test('canonical names, reused IDs, punctuation and changed answer keys have separate collision policies',()=>{
  const local=blankState(),other=blankState();
  local.banks.push(bank(1,'Café'));
  other.banks.push(bank(1,'新名'),bank(2,'  Cafe\u0301 ','更新版'),bank(3,'没有冲突'));
  answer(local,question('a|b','c'),'m');
  answer(other,question('a','b|c'),'n');
  answer(other,question('a|b','d'),'m');
  answer(other,question('a|b','c'),'c');
  answer(local,question('Café'),'o');
  answer(other,question(' Cafe\u0301 '),'o');
  const plan=recoveryPlan(local,raw(other));
  assert.equal(plan.conflicts.length,2);
  assert.equal(plan.counts.add.records,2);
  plan.select(all).apply(local);
  assert.deepEqual(local.banks.map(b=>b.id),['b-1','b-3']);
  assert.equal(local.records.length,4);
  assert.deepEqual(readState(raw(local)),local);
});

test('a changed local state invalidates add and replace even if another tab reused the same revision',()=>{
  const {local,other}=fixtures();
  const disk=storageOf(local),db=createStore(disk);
  const plan=recoveryPlan(db.get(),raw(other));
  const selected=plan.select(all);
  const changed={...local,settings:{...local.settings,rate:2}};
  disk.saved=raw(changed);
  for (const fn of [selected.apply,plan.replace]) assert.throws(()=>db.change(fn),/预览后/);
  assert.equal(disk.writes,0);
  assert.deepEqual(db.get(),changed);
  assert.equal(disk.saved,raw(changed));
});

test('full replacement is a separate action, ignores add-only choices and increments only the local revision',()=>{
  const {local,other}=fixtures();
  other.rev=700;
  const disk=storageOf(local),db=createStore(disk);
  const plan=recoveryPlan(db.get(),raw(other));
  plan.select({records:true});
  assert.equal(db.change(plan.replace),true);
  assert.deepEqual(db.get(),{...other,rev:local.rev+1});
  assert.equal(disk.writes,1);
  assert.deepEqual(readState(disk.saved),db.get());
});

test('quota errors commit neither part of a merge nor a replacement',()=>{
  const {local,other}=fixtures();
  const disk=storageOf(local),db=createStore(disk);
  const plan=recoveryPlan(db.get(),raw(other));
  disk.full=true;
  for(const edit of [plan.select(all).apply,plan.replace]){
    assert.throws(()=>db.change(edit),/已保留/);
    assert.equal(disk.saved,raw(local));
    assert.deepEqual(db.get(),local);
    assert.equal(disk.writes,0);
  }
  disk.full=false;
  assert.equal(db.change(plan.select(all).apply),true);
  assert.equal(disk.writes,1);
});

test('capacity failures block a whole selection and permit a smaller explicit selection',()=>{
  const local=blankState(),other=blankState();
  local.banks=Array.from({length:20},(_,i)=>bank(i));
  local.media=Array.from({length:200},(_,i)=>media(i));
  other.banks.push(bank(500));
  other.media.push(media(800));
  answer(other,question('新题'),'二');
  const plan=recoveryPlan(local,raw(other));
  assert.match(plan.select(all).problem,/200 个/);
  assert.match(plan.select({banks:true}).problem,/20 个/);
  const disk=storageOf(local),db=createStore(disk);
  assert.throws(()=>db.change(plan.select(all).apply));
  assert.equal(disk.writes,0);
  assert.equal(db.change(plan.select({records:true}).apply),true);
  assert.equal(db.get().records.length,1);
  assert.equal(db.get().media.length,200);
  assert.equal(db.get().banks.length,20);
});

test('a legal incoming backup may exceed combined history or text budgets without affecting current data',()=>{
  const local=blankState(),other=blankState();
  const template=blankState();
  answer(template,question('模版'),'二');
  const records=(base,n,extra='')=>Array.from({length:n},(_,i)=>({...template.records[0],
    q:{...template.records[0].q,question:'题号'+(base+i),explanation:extra}}));
  local.records=records(0,3000);
  other.records=records(3000,1);
  assert.match(recoveryPlan(local,raw(other)).select(all).problem,/3000/);
  local.records=records(0,1500,'甲'.repeat(1400));
  other.records=records(1500,1500,'乙'.repeat(1400));
  assert.ok(raw(local).length<MAX_STATE && raw(other).length<MAX_STATE);
  const plan=recoveryPlan(local,raw(other));
  assert.match(plan.select(all).problem,/大小限制/);
  assert.equal(plan.replacementProblem,'');
});

test('read only strict UTF-8 and validate the entire format before suggesting changes',async()=>{
  const good=blankState();
  const bytes=new Blob(['\ufeff',raw(good)]);
  assert.deepEqual(readState(await readBackupFile(bytes)),good);
  await assert.rejects(readBackupFile(new Blob([new Uint8Array([0xff])])),/UTF-8/);
  await assert.rejects(readBackupFile({size:5,arrayBuffer:async()=>new ArrayBuffer(4)}),/不完整/);
  await assert.rejects(readBackupFile({size:MAX_STATE*3+1}),/过大/);
  await assert.rejects(readBackupFile(new Blob()),/为空/);
  for(const edit of [o=>o.format='StudyLoop/99',o=>o.banks=[{id:'broken'}],
    o=>o.banks=[{id:'b-new',name:'口算',questions:[{solved:true,question:'1+1'}]}],
    o=>o.marks.lost={position:1,duration:1,complete:true},o=>o.settings.rate=9]){
    const wrong=structuredClone(good);
    edit(wrong);
    assert.throws(()=>recoveryPlan(good,raw(wrong)),/备份内容不完整/);
    assert.deepEqual(good,blankState());
  }
});

test('counter overflows and broken input cannot turn the previous save into an unreadable backup',()=>{
  const s=blankState();
  answer(s,question('符号'),'错');
  s.records[0].tries=Number.MAX_SAFE_INTEGER;
  const disk=storageOf(s),db=createStore(disk);
  assert.throws(()=>db.change(d=>answer(d,question('符号'),'错','again')),/次数已达上限/);
  assert.deepEqual(db.get(),s);
  assert.throws(()=>respond(newPractice([question('符号')],'key'),'\ud800'),/无效字符/);
  s.rev=Number.MAX_SAFE_INTEGER;
  disk.saved=raw(s);
  assert.throws(()=>db.change(d=>{d.settings.rate=2;}),/版本已达上限/);
  assert.deepEqual(readState(disk.saved),s);
  assert.equal(disk.writes,0);
});
