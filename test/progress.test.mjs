import {test} from 'node:test';
import assert from 'node:assert/strict';
import { newPractice, respond, advance, practiceSummary, stats, saveResponse, isPending, linkedQuestions } from '../lib/session.mjs';
import { orderMedia, mediaEntry, mergeMedia, gate, afterLesson, recordPosition, resumeAt } from '../lib/queue.mjs';
import { blankState, createStore, readState, addBank } from '../lib/store.mjs';
import { parseBank } from '../lib/questions.mjs';
import { templateCSV, builtInBanks } from '../app/lessons.mjs';

const bank = builtInBanks[0].questions;
const fakeStorage = () => ({
  value: null,
  getItem() { return this.value; },
  setItem(_key,value) { if(this.full) throw new Error('full'); this.value = value; }
});

test('demo, reveal and skipped questions are never graded', () => {
  const r = [], s = newPractice(bank,'first');
  assert.equal(saveResponse(r,respond(s,'','demo')),false);
  assert.equal(respond(s,'B','manual'),null);
  advance(s);
  assert.equal(saveResponse(r,respond(s,'','skip')),false);
  advance(s);
  assert.equal(s.index,2);
  assert.deepEqual(practiceSummary(s),{attempted:0, correct:0, shown:1, skipped:1});
  assert.equal(stats(r).distinct,0);
});
test('a double submit or repeated advance cannot score or skip twice', () => {
  const s = newPractice(bank,'second'), records=[];
  assert.throws(()=>respond(s,''));
  const reply = respond(s,'A');
  assert.equal(respond(s,'B'),null);
  assert.equal(saveResponse(records,reply),true);
  assert.equal(saveResponse(records,reply),false);
  advance(s); advance(s);
  assert.equal(s.index,1);
  assert.equal(records[0].tries,1);
});
test('two independent corrections clear a mistake, preserve first try and allow a later relapse', () => {
  const r = [];
  for (const [i, pick] of ['A','B','B','A'].entries()) {
    const s = newPractice(bank,'turn-'+i);
    saveResponse(r, respond(s,pick));
    assert.equal(r.length,1);
    assert.equal(isPending(r[0]), i!==2);
    assert.equal(stats(r).firstHits,0);
  }
  assert.equal(r[0].hits,2);
  assert.equal(r[0].streak,0);
  assert.equal(r[0].lastWrong,bank[0].options[0]);
});
test('lesson tags match a media file, untagged practice waits for the last lesson', () => {
  const list = parseBank(templateCSV);
  assert.equal(linkedQuestions(list,'第一讲.mp4',false).length,2);
  assert.equal(linkedQuestions(list,'第二讲.MP3',true).length,3);
  assert.equal(linkedQuestions(list,'别的课.mp4',false).length,0);
  assert.equal(afterLesson('demo', false, true),'next');
  assert.equal(afterLesson('practice',true,true),'practice');
  assert.equal(afterLesson('demo',true,false),'demo');
  assert.equal(afterLesson('stop',true,true),'stop');
  assert.equal(afterLesson('queue',true,false),'finish');
});
test('file signatures isolate same-name, same-size, same-date files with different samples', async () => {
  const file = s=>new File([s], 'clip.mp4',{lastModified:1000});
  const a=await mediaEntry(file('a')), b=await mediaEntry(file('b')), again=await mediaEntry(file('a'));
  assert.notEqual(a.id,b.id);
  assert.equal(a.id,again.id);
  assert.deepEqual(mergeMedia([a],[again,b]),[a,b]);
  const state=blankState();state.media=[a,b];
  recordPosition(state,a.id,7,25);
  recordPosition(state,b.id,14,25);
  assert.equal(state.marks[a.id].position,7);
  assert.equal(state.marks[b.id].position,14);
  assert.ok(!JSON.stringify(state).includes('blob:'));
  assert.deepEqual(readState(JSON.stringify(state)),state);
  await assert.rejects(mediaEntry(new File([], 'empty.mp4')));
  await assert.rejects(mediaEntry(new File(['ok'],'file.txt')));
});
test('missing files, stale events, nonfinite times and partial playback cannot complete a lesson', () => {
  const state=blankState();
  assert.equal(recordPosition(state,'expired',1,1,true),false);
  assert.equal(recordPosition(state,'s1',2,Infinity),false);
  recordPosition(state,'s1',11,25,true);
  assert.ok(!state.marks.s1.complete);
  assert.equal(resumeAt(state.marks.s1,25),11);
  assert.equal(resumeAt(state.marks.s1,10),0);
  recordPosition(state,'s1',25,25,true);
  assert.ok(state.marks.s1.complete);
  assert.equal(resumeAt(state.marks.s1,25),0);
  const token=gate(), previous=token.issue(), current=token.issue();
  assert.ok(!previous()&&current());token.revoke();assert.ok(!current());
});
test('course file names use numeric order', () => {
  assert.deepEqual(orderMedia([{name:'课10.mp4'},{name:'课2.mp4'}]).map(e=>e.name),['课2.mp4','课10.mp4']);
});
test('new media or banks above capacity are rejected without partial additions', () => {
  const original=Array.from({length:200},(_,id)=>({id}));
  assert.throws(()=>mergeMedia(original,[{id:201}]));
  assert.equal(original.length,200);
  const state=blankState();addBank(state,{id:'b-test',name:'示例',questions:bank});
  assert.throws(()=>addBank(state,{id:'b-other',name:'示例',questions:bank}));
  assert.equal(state.banks.length,1);
});
test('backup supports answered and calculated questions, rejects malformed file names, records and settings', () => {
  const s=blankState();addBank(s,{id:'b-home',name:'local',questions:parseBank(templateCSV)});
  saveResponse(s.records,respond(newPractice(builtInBanks[1].questions,'a'),'B'));
  assert.deepEqual(readState(JSON.stringify(s)),s);
  for(const bad of [null,{}, {...s,format:'v0'}, {...s,settings:{...s.settings,rate:120}},
    {...s,records:[...s.records,...s.records]}, {...s,current:{...s.current,bank:'b-bad'}},
    {...s,media:[{name:'danger.exe'}]}, {...s,marks:{constructor:{duration:7,position:2}}}]) {
    assert.throws(()=>readState(JSON.stringify(bad)));
  }
});
test('failed storage transaction leaves durable data and UI snapshot intact', async () => {
  const storage=fakeStorage(),db=createStore(storage);
  await db.change(d=>{d.settings.rate=1.25});
  const previous=storage.value;
  storage.full=true;
  assert.throws(()=>db.change(d=>{d.settings.rate=1.5}),/已保留/u);
  assert.equal(db.get().settings.rate,1.25);
  assert.equal(storage.value,previous);
  storage.value='broken';
  assert.throws(()=>db.refresh(),/JSON/u);
  assert.equal(storage.value,'broken');
});
test('two tabs re-read before committing and keep unrelated progress intact', async () => {
  const storage=fakeStorage();
  let chain=Promise.resolve();
  const lock=fn=>chain=chain.then(fn);
  const tab1=createStore(storage,lock), tab2=createStore(storage,lock);
  await Promise.all([tab1.change(d=>recordPosition(d,'s1',4,10)),
    tab2.change(d=>saveResponse(d.records,respond(newPractice(bank,'r'),'A')))]);
  tab1.refresh();
  assert.equal(tab1.get().marks.s1.position,4);
  assert.equal(tab1.get().records[0].lastWrong,bank[0].options[0]);
  assert.equal(tab2.get().rev,2);
});
