import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseBank, validateBank, isRight } from '../lib/questions.mjs';
import { evaluateBank, parseResponses, reviewBank, renderReport } from '../lib/report.mjs';
import { recordBatch, stats } from '../lib/session.mjs';
import { createStore, readState } from '../lib/store.mjs';

const root = fileURLToPath(new URL('..',import.meta.url));
const run = (args=[],input='',app='bin/studyloop.mjs')=>spawnSync(process.execPath,[app,...args],{cwd:root,encoding:'utf8',input,timeout:15000});
const bank = parseBank(readFileSync(new URL('../examples/课后练习.csv',import.meta.url),'utf8'));

test('batch responses preserve blank lines, judgement labels, multi-select and text numbers',()=>{
  const values = parseResponses('\ufeffb\r\nＣ、Ａ\r\ntrue\r\n\r\n7\r\n',bank);
  assert.deepEqual(values,['B','AC','A','','7']);
  assert.deepEqual(values,parseResponses('["B","AC",true,null,7]',bank));
  assert.deepEqual(evaluateBank(bank,values).summary,{total:5,calculated:1,attempted:4,correct:4,wrong:0,skipped:1});
});

test('bad rows are rejected before grading, including a typo in the final choice',()=>{
  for(const source of ['B\nAC\n正确\n150', 'B\nAC\n正确\n150\n7\nextra',
    'B\nAZ\n正确\n150\n7', 'B\nAA\n正确\n150\n7', 'B\nAC\nAB\n150\n7',
    '[[],"AC",true,150,7]', '["B","AC",true,150,{}]', '[1', '["B","AC",true,1e333,7]']) {
    assert.throws(()=>parseResponses(source,bank));
  }
  assert.throws(()=>parseResponses('A'.repeat(1024*1024+1),bank),/MiB/);
});

test('review exports wrong answers only and never includes a personal response',()=>{
  const graded = evaluateBank(bank,parseResponses('["D","AC",false,null,7]',bank));
  const retry = reviewBank(bank,graded);
  assert.equal(graded.summary.correct,2);
  assert.equal(graded.summary.skipped,1);
  assert.equal(retry.questions.length,2);
  assert.ok(retry.questions.every(row=>!('input' in row)));
  assert.deepEqual(parseBank(JSON.stringify(retry)),[bank[0],bank[2]]);
  assert.deepEqual(reviewBank(bank,evaluateBank(bank,['B','AC','A','150','7'])),{questions:[]});
  assert.throws(()=>reviewBank(bank,evaluateBank(bank)));
});

test('a batch in history uses the same scoring rules and can be replayed safely',()=>{
  const records = [];
  const values = parseResponses('B\nAD\n\n150\n9',bank);
  assert.equal(recordBatch(records,bank,values,'batch1',1),true);
  assert.equal(recordBatch(records,bank,values,'batch1',2),false);
  assert.deepEqual(stats(records),{distinct:4,firstHits:2,answers:4,correct:2,pending:2});
  assert.equal(records.find(r=>r.q===bank[1]).lastWrong,'2、7');
  const correct = parseResponses('B\nAC\n\n150\n7',bank);
  recordBatch(records,bank,correct,'batch2',3);
  assert.equal(stats(records).pending,2);
  recordBatch(records,bank,correct,'batch3',4);
  assert.deepEqual(stats(records),{distinct:4,firstHits:2,answers:12,correct:10,pending:0});
});

test('a failed final row or failed write cannot partially commit a batch',()=>{
  let raw = null;
  const db = createStore({getItem:()=>raw,setItem:(_,value)=>{raw=value;}});
  db.change(s=>recordBatch(s.records,bank,['B','AC','B','',''],'first',1));
  const before = raw;
  assert.throws(()=>db.change(s=>recordBatch(s.records,bank,['B','AC','A','150','x'.repeat(261)],'second')));
  assert.equal(raw,before);
  assert.deepEqual(db.get(),readState(before));
});

test('manual grading can accept the full, exact result of long multiplications',()=>{
  const q = validateBank(['9999999999999999999999 × 9999999999'])[0];
  assert.ok(q.answer.length>25);
  assert.ok(isRight(q,q.answer));
  assert.equal(isRight(q,q.question),false);
});

test('Markdown and plain results do not put imported markup into headings or terminal escapes',()=>{
  const source=validateBank([{question:'<img src=x>',answer:'text',explanation:'line\n# forged\n\n~~~\n<a href="x">link</a>'}]);
  const report=evaluateBank(source);
  const md=renderReport(report,'md');
  assert.match(md,/^    <img src=x>$/mu);
  assert.match(md,/^    # forged$/mu);
  assert.match(md,/^    <a /mu);
  assert.doesNotMatch(md,/^# forged/mu);
  assert.equal(report.rows[0].correct,null);
  assert.equal(report.summary.attempted,0);
});

test('standalone CLI and bundled Skill agree on every grade',()=>{
  const args=['examples/math.txt','-a','examples/answers.json','-f','json'];
  const cli=run(args);
  const skill=run(args,'','skills/studyloop/scripts/studyloop.mjs');
  assert.equal(cli.status,0,cli.stderr);
  assert.equal(skill.status,0,skill.stderr);
  assert.equal(cli.stdout,skill.stdout);
  assert.deepEqual(JSON.parse(cli.stdout).summary,{total:5,calculated:5,attempted:4,correct:3,wrong:1,skipped:1});
  const retry=run([...args.slice(0,3),'-f','review']);
  const check=run(['-','-f','json'],retry.stdout);
  assert.equal(JSON.parse(check.stdout).rows[0].answer,'0.3');
});

test('CLI supports stdin and exits nonzero without partial output on bad inputs',()=>{
  const ok=run(['-','--format','json'],'0.1 + 0.2\n1/3\n');
  assert.deepEqual(JSON.parse(ok.stdout).rows.map(row=>row.answer),['0.3','1/3']);
  for (const [args,data] of [[['-'],'1+1\n1/0'],[['-'],Buffer.from([0xff])],
    [['-','--answers','-'],'1+1'],[['-','--format','review'],'1+1'],
    [['-','-f','xml'],'1+1'],[['--exfiltrate'],''],[['nonexistent/none.txt'],'']]) {
    const result = run(args,data);
    assert.equal(result.status,1);
    assert.equal(result.stdout,'');
    assert.match(result.stderr,/StudyLoop/u);
  }
});

test('bundled CLI, offline page, and source agree on version',()=>{
  const info = name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
  const pkg=JSON.parse(info('package.json'));
  for (const tool of ['bin/studyloop.mjs','skills/studyloop/scripts/studyloop.mjs']) {
    assert.equal(run(['--version'],'',tool).stdout.trim(),pkg.version);
  }
  assert.ok(info('StudyLoop.html').includes('v'+pkg.version+'</span>'));
});
