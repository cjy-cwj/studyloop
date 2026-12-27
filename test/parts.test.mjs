import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { parseBank, validateBank, sourceQuestion, BANK_LIMIT, identity } from '../lib/questions.mjs';
import { exerciseParts, partFile, PART_LIMIT, renderReviewParts } from '../lib/parts.mjs';
import { storedZip } from '../lib/zip.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const large=['题目,答案,解析',...Array.from({length:600},(_,i)=>'题号'+i+',甲,'+'议'.repeat(570))].join('\n');
const checked=questions=>{
  const parts=exerciseParts(questions);
  let next=1;
  const restored=[];
  for(const p of parts) {
    assert.equal(p.first,next);
    assert.equal(p.bytes,Buffer.byteLength(p.json));
    assert.ok(p.bytes<=PART_LIMIT);
    const json='\ufeff'+p.json+'\r\n';
    const bank=parseBank(json);
    assert.equal(bank.length,p.last-p.first+1);
    restored.push(...bank);
    next=p.last+1;
  }
  assert.deepEqual(restored,questions);
  return parts;
};

test('a valid UTF-8 table becomes larger as JSON and splits without losing even one question',()=>{
  assert.ok(Buffer.byteLength(large)<BANK_LIMIT);
  const bank=parseBank(large);
  assert.equal(bank.length,600);
  const old=JSON.stringify({questions:bank.map(sourceQuestion)});
  assert.throws(()=>parseBank(old),/1 MiB/);
  const parts=checked(bank);
  assert.deepEqual(parts.map(p=>p.reason),['size','end']);
  assert.equal(parts[1].last,600);
  assert.ok(parts[0].bytes>1040000);
});

test('use the actual JSON byte cost including quotes, emoji, CRLF, escapes and commas',()=>{
  const rows=Array.from({length:600},(_,i)=>({
    question:'字符 🌿 '+i,answer:'通用',explanation:'甲"\\\r\n🌿\t'.repeat(100)+i
  }));
  const bank=validateBank(rows);
  const parts=checked(bank);
  assert.equal(parts.length,2);
  // Find the exact byte threshold without depending on a particular row length.
  const whole=bank.slice(0,parts[0].last);
  const spare=PART_LIMIT-parts[0].bytes;
  const n=whole.length;
  for(let i=0;i<spare;i++)whole[i%n].explanation+='x';
  assert.equal(checked(whole)[0].bytes,PART_LIMIT);
  whole[0].explanation+='!';
  assert.equal(checked(whole).length,2);
});

test('two records with the same prompt but different keys never land in one imported bank',()=>{
  const q1=validateBank([{question:'代号？',options:['甲','乙'],answer:'A'}])[0];
  const q2=validateBank([{question:'代号？',options:['乙','甲'],answer:'A'}])[0];
  const q3=validateBank([{question:'代号？',options:['乙','甲'],answer:'A',lesson:'另一个课程'}])[0];
  assert.notEqual(identity(q1),identity(q2));
  assert.throws(()=>validateBank([q1,q2]),/重复/);
  const parts=checked([q1,q2,q3]);
  assert.deepEqual(parts.map(p=>[p.first,p.last,p.reason]),[[1,1,'duplicate'],[2,3,'end']]);
});

test('3000 recorded questions fit in five ordered banks and preserve calculated answers',()=>{
  const rows=Array.from({length:3000},(_,i)=>validateBank([i+'+2'])[0]);
  assert.deepEqual(checked(rows).map(p=>p.last),[600,1200,1800,2400,3000]);
  assert.throws(()=>exerciseParts(rows.concat(rows[0])),/3000/);
  assert.equal(partFile(1,123),'part-002-of-123.json');
  for(const pair of [[1,1],[-1,1],[0,0],[0,3001],[1.1,3]])assert.throws(()=>partFile(...pair));
});

test('wrong-answer exports and part lists handle empty, single and multiple banks explicitly',()=>{
  assert.deepEqual(exerciseParts([]),[]);
  assert.deepEqual(JSON.parse(renderReviewParts([])),{questions:[]});
  assert.deepEqual(JSON.parse(renderReviewParts([],'list')),{questions:0,parts:[]});
  assert.throws(()=>renderReviewParts([],'1'),/没有错题/);
  const q=validateBank(['1+1','3*4']);
  assert.deepEqual(parseBank(renderReviewParts(q)),q);
  assert.equal(renderReviewParts(q,'1'),renderReviewParts(q));
  for(const n of ['0','-1','1.0','01','','1e0','2',' 1','NaN'])assert.throws(()=>renderReviewParts(q,n));
  assert.throws(()=>renderReviewParts([...q,...q]),/--part list/);
});

test('ZIP files have fixed paths, matching UTF-8 payloads, offsets and independent CRCs',()=>{
  const parts=checked(parseBank(large));
  const entries=parts.map((p,i)=>['studyloop/'+partFile(i,parts.length),p.json]);
  const bytes=Buffer.from(storedZip(new Map(entries)));
  assert.deepEqual(Buffer.from(storedZip(new Map([...entries].reverse()))),bytes);
  const end=bytes.length-22;
  assert.equal(bytes.readUInt32LE(end),0x06054b50);
  assert.equal(bytes.readUInt16LE(end+10),parts.length);
  let pos=bytes.readUInt32LE(end+16);
  const index=pos;
  let local=0;
  for(const [path,json] of entries){
    assert.equal(bytes.readUInt32LE(pos),0x02014b50);
    assert.equal(bytes.readUInt32LE(pos+42),local);
    assert.equal(bytes.readUInt32LE(local),0x04034b50);
    const length=bytes.readUInt16LE(pos+28);
    assert.equal(bytes.subarray(pos+46,pos+46+length).toString(),path);
    assert.equal(bytes.subarray(local+30,local+30+length).toString(),path);
    const size=bytes.readUInt32LE(pos+24);
    const start=local+30+length;
    const data=bytes.subarray(start,start+size);
    assert.equal(data.toString(),json);
    assert.equal(crc32(data),bytes.readUInt32LE(pos+16));
    assert.equal(crc32(data),bytes.readUInt32LE(local+14));
    pos+=46+length;
    local=start+size;
  }
  assert.equal(pos,end);
  assert.equal(local,index);
  assert.throws(()=>storedZip(new Map([['studyloop/../other','a']])));
  assert.throws(()=>storedZip(new Map([['studyloop/test','a'],['studyloop/TEST','b']])));
  assert.throws(()=>storedZip(new Map([['studyloop/x',new Uint8Array(16*1024*1024)]])));
});

test('CLI and Skill refuse partial output, then return all parts as individually reusable JSON',()=>{
  const dir=mkdtempSync(join(tmpdir(),'studyloop-parts-'));
  const sheet=join(dir,'answers.json');
  try{
    writeFileSync(sheet,JSON.stringify(Array(600).fill('乙')),{flag:'wx'});
    for(const app of ['bin/studyloop.mjs','skills/studyloop/scripts/studyloop.mjs']){
      const run=(args)=>spawnSync(process.execPath,[app,...args],{
        cwd:root,input:large,encoding:'utf8',maxBuffer:2*1024*1024,timeout:20000});
      const base=['-','--answers',sheet,'--format','review'];
      const plain=run(base);
      assert.equal(plain.status,1,plain.stderr);
      assert.equal(plain.stdout,'');
      assert.match(plain.stderr,/--part list/);
      const index=run([...base,'--part','list']);
      assert.equal(index.status,0,index.stderr);
      const {questions,parts}=JSON.parse(index.stdout);
      assert.equal(questions,600);
      assert.equal(parts.length,2);
      const restored=[];
      for(const item of parts){
        const got=run([...base,'--part',String(item.number)]);
        assert.equal(got.status,0,got.stderr);
        assert.ok(Buffer.byteLength(got.stdout)<=BANK_LIMIT);
        assert.equal(Buffer.byteLength(got.stdout.trimEnd()),item.bytes);
        restored.push(...parseBank(got.stdout));
      }
      assert.deepEqual(restored,parseBank(large));
      for(const args of [[...base,'--part','3'],['-','--part','1'],['--captions','-','--part','1']]){
        const bad=run(args);
        assert.equal(bad.status,1);
        assert.equal(bad.stdout,'');
      }
    }
  } finally {
    unlinkSync(sheet);
    rmdirSync(dir);
  }
});
