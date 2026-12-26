import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calculate, numericAnswerMatches } from '../lib/arithmetic.mjs';
import { validateBank, parseBank, isRight, answerText, identity, readRows, sourceQuestion } from '../lib/questions.mjs';
import { builtInBanks, templateCSV } from '../app/lessons.mjs';

test('exact decimal and fraction arithmetic with precedence, signs and parentheses', () => {
  for (const [expression, result] of [
    ['0.1 + 0.2','0.3'],['1÷3','1/3'],['12×(8−3) = ?','60'],['１２＋３×８','36'],
    ['计算：−.5 × 100','-50'],['3/2-1.5','0'],['2 / 3 * 6','4'],['1+-2','-1'],['15% × 200','30'],
    ['(1-8)/3','-7/3'],['1 - (2 - 4)','3'],['1/8','0.125'],['(10+5)%','0.15'],['8 / 2 / 4','1']
  ]) assert.equal(calculate(expression).value, result, expression);
  assert.deepEqual(calculate('12×(8-3)').steps, ['8 - 3 = 5','12 × 5 = 60']);
});
test('unsupported operations, missing digits, long input, executable text and zero division fail', () => {
  for (const bad of ['1/0','1÷(2-2)','(','.','1.2.3','2 3','2(4)','12+','x=2','1;throw 1','alert(1)','2**3','2^3','1%2','', '-'.repeat(97)+'1', '1'.repeat(26)]) {
    assert.throws(() => calculate(bad), bad);
  }
});
test('manual math grading accepts equivalent fractions and rejects copied expressions', () => {
  assert.ok(numericAnswerMatches('0.5', '2 / 4'));
  assert.ok(numericAnswerMatches('0.5', '50%'));
  assert.ok(!numericAnswerMatches('0.5', '0.4+0.1'));
  assert.ok(!numericAnswerMatches('0.5', '1/0'));
  assert.ok(!numericAnswerMatches('0', ''));
});
test('CSV supports embedded quotes, commas, wrapped lines and a BOM', () => {
  const csv = '\ufeff题目,A,B,答案,解析\r\n"英文 ""yes"", 含义？",是,不是,A,"第一行\n第二行"';
  const [q] = parseBank(csv);
  assert.equal(q.question, '英文 "yes", 含义？');
  assert.equal(q.explanation, '第一行\n第二行');
  assert.equal(answerText(q),'A. 是');
  assert.throws(() => readRows('"bad"x,ok'));
  assert.throws(() => readRows('"unfinished'));
});
test('tab-separated Chinese and English tables support multiple answers and judgements', () => {
  const [q, j] = parseBank('question\tA\tB\tC\tanswer\nNumbers\t1\tno\t2\tC、A\nEarth is flat\t\t\t\tfalse');
  assert.ok(isRight(q,['C','A']));
  assert.equal(isRight(q,'A'), false);
  assert.equal(q.kind,'multiple');
  assert.equal(answerText(j),'B. 错误');
});
test('answer-free arithmetic choice must have exactly one match', () => {
  const [q] = validateBank([{question:'1 ÷ 2', options:['2','50%','1']}]);
  assert.equal(q.answer, 'B');
  assert.equal(q.solved,true);
  assert.deepEqual(validateBank([sourceQuestion(q)])[0],q);
  assert.throws(() => validateBank([{question:'1 ÷ 2', options:['0.5','50%']}]), /唯一/u);
  assert.throws(() => validateBank([{question:'1 ÷ 2', options:['1','2']}]), /唯一/u);
});
test('unknown text and malformed data never fabricate a key', () => {
  for (const bad of ['无答案的文字题','[]','{}','{','题目,A,B,答案\n甲,a,b,C','题目,A,C,答案\n甲,a,b,A',
    '题目,A,B,答案\n甲,a,b,AA','计算题,答案\n3+1,4','题目,A,B,答案\n甲,a,a,A','题目,答案,answer\n甲,a,a',
    '题目,答案\n甲,是,多余','题目,答案\n甲,是\n甲,否','1+'.repeat(600000),Array.from({length:601},(_,i)=>i+'+1').join('\n')]) {
    assert.throws(()=>parseBank(bad));
  }
  assert.throws(()=>validateBank([{question:'x',answer:'ok'},null]),/第 2 题/u);
});
test('identity follows answer text through a reordered option list', () => {
  const [a] = validateBank([{ question:'pick',options:['dog','cat'],answer:'A' }]);
  const [b] = validateBank([{ question:'pick',options:['cat','dog'],answer:'B' }]);
  assert.equal(identity(a),identity(b));
  assert.notEqual(identity(a),identity({...b,answer:'A'}));
});
test('shipped template and examples re-import as shown', () => {
  const csv = readFileSync(new URL('../examples/课后练习.csv',import.meta.url),'utf8');
  assert.equal(csv.trim().replaceAll('\r',''),templateCSV.replaceAll('\r',''));
  const q = parseBank(csv);
  assert.deepEqual(q.map(row=>row.answer),['B','AC','A','150','7']);
  assert.equal(parseBank(readFileSync(new URL('../examples/math.txt', import.meta.url),'utf8')).length,5);
  for (const bank of builtInBanks) assert.deepEqual(validateBank(bank.questions.map(sourceQuestion)),bank.questions);
});
