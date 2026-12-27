import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { captionQuestions } from '../lib/cloze.mjs';
import { parseCaptions } from '../lib/captions.mjs';
import { sourceQuestion, parseBank, LETTERS, isRight } from '../lib/questions.mjs';
import { evaluateBank } from '../lib/report.mjs';
import { lessons, lessonTerms } from '../app/lessons.mjs';

const path=file=>fileURLToPath(new URL('../'+file,import.meta.url));
const source=readFileSync(path('examples/intro.vtt'),'utf8');
const intro=parseCaptions(source);
const testRows = lines=>lines.map((text,i)=>({text,startMs:i*2000,endMs:i*2000+1954}));
const key=q=>q.options[LETTERS.indexOf(q.answer)];

test('all demo lessons make playable questions with the original sentence and timestamp in each explanation',()=>{
  for (const lesson of lessons) {
    const cues=testRows(lesson.frames.map(row=>row[1]));
    const questions=captionQuestions(cues,lessonTerms[lesson.id]);
    assert.equal(questions.length,3);
    questions.forEach((q,i)=>{
      assert.equal(q.kind,'single');
      assert.ok(q.explanation.endsWith(cues[i].text));
      assert.ok(q.question.includes('____'));
      assert.ok(!q.question.includes(key(q)));
      assert.ok(q.question.replaceAll('____',key(q)).endsWith(cues[i].text));
      assert.ok(isRight(q,q.answer));
    });
    const backup=JSON.stringify({questions:questions.map(sourceQuestion)});
    assert.deepEqual(parseBank(backup),questions);
  }
});

test('overlapping candidates reassign the flexible term instead of losing the constrained one',()=>{
  const pair=captionQuestions(testRows(['甲与乙都是第一组。','第二次看甲。']),['甲','乙']);
  assert.deepEqual(pair.map(key),['乙','甲']);
  assert.throws(()=>captionQuestions(testRows(['甲与乙都是第一组。']),['甲','乙']),/不同原句/u);
});

test('repeated exact words are all hidden and the original capitalization is required',()=>{
  const qs=captionQuestions(testRows(['A+B 的值等于 A+B。','Café 代表咖啡屋。']),['A+B','Cafe\u0301']);
  assert.equal(qs[0].question.split('____').length,3);
  assert.equal(key(qs[1]),'Café');
  assert.throws(()=>captionQuestions(intro,['setup.md','磁盘']),/第 1 个词/u);
});

test('empty context, unsupported input, ambiguous keywords and missing words produce no guessed questions',()=>{
  const rows=testRows(['甲','甲，甲。','其他内容乙','原句____甲']);
  assert.throws(()=>captionQuestions(rows,['甲','乙']),/找不到合适/u);
  for (const words of [[],['磁盘'],['a','b','c','d','e','f','g','h','i'],['。','磁盘'],['磁盘',''],['磁盘','磁盘'],
    ['Guide','Guide.md'],['磁盘','磁盘上'],['guide.md','ＧＵＩＤＥ.md'],['A'.repeat(61),'磁盘'],['a\u001b','b']]){
    assert.throws(()=>captionQuestions(intro,words));
  }
});

test('eight terms can each use a different cue even when a popular word is in many rows',()=>{
  const terms=Array.from('甲乙丙丁戊己庚辛');
  const rows=testRows(terms.map((term,i)=>'复习甲，再看'+term+'，这是第'+(i+1)+'句。'));
  const questions=captionQuestions(rows,terms);
  assert.equal(questions.length,8);
  assert.equal(new Set(questions.map(key)).size,8);
  assert.ok(questions.every(q=>q.options.length===8));
  assert.deepEqual(rows.map(r=>r.text),terms.map((term,i)=>'复习甲，再看'+term+'，这是第'+(i+1)+'句。'));
});

test('both CLIs create the same self-check bank, ready for exact grading and retry',()=>{
  const args=['--captions','-','--term','磁盘','--term','大小写','--term','Setup.md','--format','json'];
  const outputs=['bin/studyloop.mjs','skills/studyloop/scripts/studyloop.mjs'].map(file=>
    spawnSync(process.execPath,[path(file),...args],{input:source,encoding:'utf8',windowsHide:true,timeout:10000}));
  for (const r of outputs) assert.equal(r.status,0,r.stderr);
  assert.equal(outputs[0].stdout,outputs[1].stdout);
  const bank=parseBank(outputs[0].stdout);
  assert.deepEqual(bank.map(key),['大小写','磁盘','Setup.md']);
  assert.deepEqual(evaluateBank(bank,[bank[0].answer,bank[2].answer,null]).summary,
    {total:3,calculated:0,attempted:2,correct:1,wrong:1,skipped:1});
});

test('the CLI refuses ambiguous input modes and writes no partial bank',()=>{
  for (const args of [['--term','one','-'],['--captions','-','--term','one'],['--captions','-','--term','one','-f','json'],
    ['--captions','-','--term','磁盘','--term','大小写','--find','磁盘','-f','json']]) {
    const r=spawnSync(process.execPath,[path('bin/studyloop.mjs'),...args],{input:source,encoding:'utf8',windowsHide:true,timeout:10000});
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
  }
});
