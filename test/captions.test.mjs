import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { CAPTION_LIMIT, MAX_CUES, cueLabel, cueIndex, cueReport, cueClip, parseCaptions } from '../lib/captions.mjs';
import { lessons } from '../app/lessons.mjs';

const here = relative=>fileURLToPath(new URL('../'+relative,import.meta.url));
const sample = readFileSync(here('examples/intro.vtt'),'utf8');
const intro = parseCaptions(sample);
const via = (path,args,body='')=>spawnSync(process.execPath,[here(path),...args],{encoding:'utf8',input:body,timeout:12000,windowsHide:true});
const cli = 'bin/studyloop.mjs';
const bundled = 'skills/studyloop/scripts/studyloop.mjs';
const block = '00:00:05,130 --> 00:00:06,042\n上课';

test('SRT reads a BOM, mixed line endings, cue numbers, inline text, and out-of-order cues',()=>{
  const text = '\uFEFF1\r\n'+block+'\r\n \t\r\n2\r00:00:00,000 --> 00:00:01,005\r<i>半</i>径\rR &amp; r';
  assert.deepEqual(parseCaptions(text),[
    {startMs:0,endMs:1005,text:'半径 R & r'},
    {startMs:5130,endMs:6042,text:'上课'}
  ]);
});

test('WebVTT ignores metadata, styles, notes, cue identifiers and layout hints',()=>{
  const vtt = 'WEBVTT 讲义\nLanguage: zh\n\nNOTE private\nsecret\n\nSTYLE\n::cue { color: red }\n\nREGION\nid:fr\n\nunit A\n01:00:01.125 --> 01:00:02.999 align:start position:20%\n<v Speaker><b>一</b></v>\n<c.title>二</c> <01:00:02.000>&lt; 3';
  assert.deepEqual(parseCaptions(vtt),[{startMs:3601125,endMs:3602999,text:'一 二 < 3'}]);
});

test('standalone example mirrors the three built-in frames and the media duration',()=>{
  assert.equal(readFileSync(here('skills/studyloop/assets/intro.vtt'),'utf8').replaceAll('\r\n','\n'),sample.replaceAll('\r\n','\n'));
  assert.deepEqual(intro.map(row=>row.text),lessons[0].frames.map(frame=>frame[1]));
  assert.deepEqual(intro.map(row=>row.startMs),[0,8000,16000]);
  assert.equal(intro.at(-1).endMs,lessons[0].time*1000);
});

test('time labels preserve millisecond precision and long lessons',()=>{
  for (const [ms,label] of [[0,'00:00.000'],[59001,'00:59.001'],[60000,'01:00.000'],[3600000,'01:00:00.000'],[360333340,'100:05:33.340']]) assert.equal(cueLabel(ms),label);
});

test('malformed blocks, missing separators, inverted ranges or missing text fail before use',()=>{
  for (const src of [null, '', 'WEBVTT\n\nNOTE a', 'WEBVTT\n'+block, 'WEBVTT\n\n00:00.111 --> 00:02.100\n<i></i>',
    '99\n00:55.000 --> 01:00.00\nX', '00:61.000 --> 01:03.000\nX', '1\n00:30.101 --> 00:30.100\nX',
    '00:00.123 --> 00:00.123\nX', block+'\n2\n'+block, block+'\x1b[8m', '自由文本', 'foo\n'+block,
    '01:02.234 --> NaN\nX', block+'\n\n2\n00:08.000 --> 00:09.000']) assert.throws(()=>parseCaptions(src));
});

test('a broken later block reports its own number and does not return partial results',()=>{
  assert.throws(()=>parseCaptions(block+'\n\n2\n信息错误\n错误文本'),/第 2 段/u);
});

test('input size, line length, cue count and query bounds keep work local and bounded',()=>{
  assert.throws(()=>parseCaptions('汉'.repeat(Math.floor(CAPTION_LIMIT/3)+1)),/1 MiB/u);
  assert.throws(()=>parseCaptions(block+'a'.repeat(1999)),/2000/u);
  const many = (block+'\n\n').repeat(MAX_CUES);
  assert.equal(parseCaptions(many).length,MAX_CUES);
  assert.throws(()=>parseCaptions(many+block),/5000/u);
  assert.throws(()=>cueIndex(intro).find('a'.repeat(129)),/128/u);
});

test('search matches mixed width and normalized Unicode with all words in the same cue',()=>{
  const index = cueIndex([...intro,{startMs:24000,endMs:25000,text:'Café ＡＢＣ'}]);
  assert.deepEqual(index.find('　ＧＵｉＤＥ.ｍＤ　大小写'),[0]);
  assert.deepEqual(index.find('abc Cafe\u0301'),[3]);
  assert.deepEqual(index.find('guide 位置'),[]);
  assert.deepEqual(index.find('   '),[0,1,2,3]);
});

test('active cue includes start, excludes end and can return to earlier overlapping lines',()=>{
  const rows = [[100,400],[200,300],[200,250],[500,600]].map(([startMs,endMs])=>({startMs,endMs,text:'cue'}));
  const idx = cueIndex(rows);
  for (const [ms,want] of [[NaN,-1],[-1,-1],[99,-1],[100,0],[199,0],[200,2],[250,1],[300,0],[400,-1],[500,3],[600,-1],[102,0]]) assert.equal(idx.active(ms),want);
  assert.equal(cueIndex([]).active(0),-1);
});

test('cue positions agree with a linear reference after forward and backward jumps',()=>{
  const rows=Array.from({length:673},(_,i)=>({startMs:i*17,endMs:i*17+1+(i*77)%274,text:'reference'}));
  const index=cueIndex(rows);
  for(let n=0;n<2110;n++){
    const ms=(n*421)%12000;
    assert.equal(index.active(ms),rows.findLastIndex(c=>c.startMs<=ms && ms<c.endMs));
  }
});

test('clip boundaries clamp to the media, reject unavailable ranges, and ignore invalid repeats',()=>{
  assert.deepEqual(cueClip(intro[1],10,3),{start:8,end:10,count:3,pass:1});
  for (const times of [1,2,3,5]) assert.equal(cueClip(intro[0],24,times).count,times);
  for (const times of [0,4,6,-1,'1',NaN]) assert.throws(()=>cueClip(intro[0],24,times));
  for (const duration of [NaN,Infinity,0,5,8,8.19]) assert.throws(()=>cueClip(intro[1],duration,2));
  assert.equal(cueClip(intro[1],8.2,2).end,8.2);
});

test('Markdown quotes captions instead of enabling markup and JSON keeps the original text',()=>{
  const cues=parseCaptions('00:01.000 --> 00:02.000\n<img src=x> ![x](y) **x** &lt; &amp; a');
  const md=cueReport(cues,'x','md');
  assert.ok(md.includes('\\<img src=x\\>'));
  assert.ok(!md.includes('![x]'));
  assert.deepEqual(JSON.parse(cueReport(cues,'','json')).cues,cues);
  assert.deepEqual(JSON.parse(cueReport(cues,'absent','json')),{total:1,matched:0,cues:[]});
  assert.throws(()=>cueReport(cues,'','review'));
});

test('source CLI and packaged Skill return identical filtered timestamps from stdin',()=>{
  const args=['--captions','-','--find','Guide.md Setup','--format','json'];
  const source=via(cli,args,sample),skill=via(bundled,args,sample);
  assert.equal(source.status,0,source.stderr);
  assert.equal(skill.status,0,skill.stderr);
  assert.equal(source.stdout,skill.stdout);
  assert.deepEqual(JSON.parse(source.stdout),{total:3,matched:1,cues:[intro[2]]});
  const md=via(bundled,['--captions',here('skills/studyloop/assets/intro.vtt'),'--format','md']);
  assert.equal(md.status,0,md.stderr);
  assert.ok(md.stdout.startsWith('# 字幕摘录 · 3 / 3 句'));
});

test('caption CLI will not silently accept grading arguments, other files, or invalid UTF-8',()=>{
  for(const args of [['--captions','-','--answers','work.json'],['--find','word','-'],['--captions','-','--format','review'],['--captions','-','other.vtt']]){
    const output=via(cli,args,sample);
    assert.equal(output.status,1);
    assert.equal(output.stdout,'');
  }
  const bad=via(bundled,['--captions','-'],Buffer.of(0xff,0xfe,0x00));
  assert.equal(bad.status,1);
  assert.match(bad.stderr,/UTF-8/u);
});
