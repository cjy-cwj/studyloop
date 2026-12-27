import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { Script } from 'node:vm';
import { makeZip } from '../scripts/archive.mjs';
import { pageScript, downloadLinks } from '../scripts/web-page.mjs';

const get = name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
test('offline HTML has exactly one integrity-bound script and no remote resource dependency',()=>{
  const source=get('StudyLoop.html');
  const scripts=[...source.matchAll(/<script type="module">([\s\S]*?)<\/script>/gu)];
  assert.equal(scripts.length,1);
  const js=scripts[0][1];
  const hash=createHash('sha256').update(js).digest('base64');
  assert.ok(source.includes("script-src 'sha256-"+hash+"'"));
  assert.ok(source.includes("connect-src 'none'"));
  assert.doesNotMatch(source,/<(?:link|script|img|iframe|audio|video)\b[^>]*(?:href|src)="https?:/iu);
  assert.doesNotMatch(js,/\b(?:fetch|eval|Function|XMLHttpRequest|WebSocket)\s*\(|\binnerHTML\s*=/u);
  assert.doesNotMatch(source,/@@[A-Z]+@@/u);
  assert.doesNotThrow(()=>new Script(js));
});

test('hosted links are static and pinned to the current version, while offline bytes stay independently verifiable',()=>{
  const version=JSON.parse(get('package.json')).version;
  const links=downloadLinks(version);
  for(const file of ['StudyLoop.html','studyloop-skill.zip']){
    assert.ok(links.includes('href="https://github.com/cjy-cwj/studyloop/releases/download/v'+version+'/'+file+'"'));
    assert.ok(links.includes('href="./'+file+'" download'));
  }
  assert.doesNotMatch(links,/src=|<script|onclick|\/latest\//iu);
  assert.throws(()=>downloadLinks('bad/tag'));
  const raw=get('app/ui.mjs').replaceAll('\r\n','\n');
  const offline=pageScript(raw,false),web=pageScript(raw,true);
  const start=offline.indexOf('function startApp()');
  assert.ok(start>=0);
  assert.ok(get('StudyLoop.html').replaceAll('\r\n','\n').includes(offline.slice(start).trim()));
  assert.doesNotMatch(web,/site-tools|@standalone|location.hostname/u);
  assert.throws(()=>pageScript(web,false));
  assert.throws(()=>pageScript(raw+raw,true));
});

test('all page-level controls have unique IDs and the expected navigation targets',()=>{
  const html=get('StudyLoop.html').split('<script')[0];
  const ids=[...html.matchAll(/\bid="([^"]+)"/gu)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for (const id of ['page-learn','page-practice','page-review','goPlay','timeline','follow','lessonQuiz','dataBtn','popup']) {
    assert.ok(ids.includes(id),id);
  }
  for (const [,icon] of html.matchAll(/data-icon="([^"]+)"/gu)) assert.ok(ids.includes('i-'+icon),icon);
});

test('ZIP generation is deterministic, indexed, and CRC fields match the payload',()=>{
  const files=new Map([['studyloop/scripts/studyloop.mjs','hello'],['studyloop/SKILL.md','学练助手']]);
  const bytes=makeZip(files);
  assert.deepEqual(makeZip(new Map([...files].reverse())),bytes);
  const end=bytes.length-22;
  assert.equal(bytes.readUInt32LE(end),0x06054b50);
  assert.equal(bytes.readUInt16LE(end+10),files.size);
  let index=bytes.readUInt32LE(end+16);
  assert.equal(index+bytes.readUInt32LE(end+12),end);
  for (let i=0;i<files.size;i++) {
    assert.equal(bytes.readUInt32LE(index),0x02014b50);
    const at=bytes.readUInt32LE(index+42);
    const length=bytes.readUInt16LE(index+28);
    const name=bytes.subarray(index+46,index+46+length).toString();
    const size=bytes.readUInt32LE(index+24);
    const data=bytes.subarray(at+30+length,at+30+length+size);
    assert.equal(bytes.readUInt32LE(at),0x04034b50);
    assert.equal(crc32(data),bytes.readUInt32LE(at+14));
    assert.equal(bytes.readUInt32LE(index+16),bytes.readUInt32LE(at+14));
    assert.equal(data.toString(),files.get(name));
    index+=46+length;
  }
  assert.equal(index,end);
});

test('archive generation rejects extra roots, unsafe names and case colliding entries',()=>{
  for (const name of ['file.txt','/studyloop/test','studyloop/../file','studyloop/./name','studyloop/f.', 'studyloop/a\\b','studyloop//file']) {
    assert.throws(()=>makeZip(new Map([[name,'text']])));
  }
  assert.throws(()=>makeZip(new Map([['studyloop/A','1'],['studyloop/a','2']])));
});
