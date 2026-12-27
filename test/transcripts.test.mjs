import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPTION_LIMIT } from '../lib/captions.mjs';
import { gate } from '../lib/queue.mjs';
import { TRANSCRIPT_LIMIT, occupiedTranscripts, pairCaptions, readTranscript, stageTranscripts } from '../lib/transcripts.mjs';

const yes=()=>true;
const example='1\n00:00:00,001 --> 00:00:01,200\n三角形的高';
const sub=(name,body=example)=>new File([body],name,{type:'text/plain'});
const lessons=names=>names.map((name,id)=>({id:String(id),name}));
const empty=new Map();

test('batch matches by basename, not sort order, language suffix or fuzzy numbers',()=>{
  const tracks=lessons(['第一讲.mp4','A.WAV','Café.mp3','第10讲.mp4','第2讲.mp4']);
  const files=['cafe\u0301.vtt','a.SRT','第一讲.vtt','第2讲.zh-CN.srt','第1讲.srt','第10讲.vtt','.srt'].map(name=>sub(name));
  const {work,skipped}=pairCaptions(tracks,files,empty);
  assert.deepEqual(work.map(row=>row.id),['2','1','0','3']);
  assert.deepEqual(skipped.map(row=>row.name),['第2讲.zh-CN.srt','第1讲.srt','.srt']);
  assert.equal(files[0].name,'cafe\u0301.vtt');
});

test('ambiguous matches and existing tracks are explicitly skipped, never overwritten',()=>{
  const tracks=lessons(['A.wav','a.mp4','b.mp4','C.mp4']);
  const previous=new Map([['3',{size:12}]]);
  const input=[sub('A.vtt'),sub('B.srt'),sub('b.vtt'),sub('c.srt')];
  const {work,skipped}=pairCaptions(tracks,input,previous);
  assert.equal(work.length,0);
  assert.deepEqual(skipped.map(item=>item.reason),['同名课程不止一讲','有多份同名字幕','有多份同名字幕','已有字幕，请手动更换']);
  assert.equal(previous.get('3').size,12);
});

test('a bad subtitle does not block other matches or mutate the input cache',async()=>{
  const tracks=lessons(['A.mp4','B.mp3','C.webm']);
  const files=[sub('b.srt','nonsense'),sub('A.vtt'),sub('C.SRT',Buffer.of(0xfe,0xff))];
  const result=await stageTranscripts(tracks,files,empty,yes);
  assert.equal(result.added.size,1);
  assert.equal(result.added.get('0').cues[0].text,'三角形的高');
  assert.equal(result.skipped.length,2);
  assert.match(result.skipped[1].reason,/UTF-8/u);
  assert.equal(empty.size,0);
});

test('a delayed read is discarded when the active lesson changes',async()=>{
  const gatekeeper=gate(), current=gatekeeper.issue();
  let resolve;
  const file={name:'B.srt',size:60,arrayBuffer:()=>new Promise(done=>{resolve=done;})};
  const loading=stageTranscripts(lessons(['B.wav']),[file],empty,current);
  gatekeeper.revoke();
  resolve(new TextEncoder().encode(example).buffer);
  assert.equal(await loading,null);
  assert.equal(await stageTranscripts([],[],empty,current),null);
});

test('file and aggregate byte limits apply before reading and replacing an existing track reclaims its size',async()=>{
  const file={name:'full.srt',size:CAPTION_LIMIT+1,arrayBuffer:()=>{throw Error('should not read');}};
  await assert.rejects(readTranscript(file),/1 MiB/u);
  await assert.rejects(readTranscript(sub('wrong.txt')),/srt/u);
  await assert.rejects(readTranscript(sub('valid.srt'),TRANSCRIPT_LIMIT),/5 MiB/u);
  const attached=new Map([['a',{size:1000}],['b',{size:1400}]]);
  assert.equal(occupiedTranscripts(attached),2400);
  assert.equal(occupiedTranscripts(attached,'a'),1400);
  const split=await stageTranscripts(lessons(['a.wav','b.wav']),[sub('a.srt'),sub('b.srt')],new Map([['old',{size:TRANSCRIPT_LIMIT-sub('a.srt').size}]]),yes);
  assert.equal(split.added.size,1);
  assert.match(split.skipped[0].reason,/5 MiB/u);
  await assert.rejects(stageTranscripts([],Array(201).fill(sub('a.srt')),empty,yes),/200/u);
});

test('a complete 200-file batch stays deterministic and never borrows private file names',async()=>{
  const names=Array.from({length:200},(_,i)=>'L'+(i+1));
  const tracks=lessons(names.map(n=>n+'.wav'));
  const files=names.map(n=>sub(n+'.srt',example+' '+n)).reverse();
  const {added,skipped}=await stageTranscripts(tracks,files,empty,yes);
  assert.equal(added.size,200);
  assert.equal(skipped.length,0);
  for(let i=0;i<200;i++) assert.equal(added.get(String(i)).cues[0].text,'三角形的高 L'+(i+1));
});
