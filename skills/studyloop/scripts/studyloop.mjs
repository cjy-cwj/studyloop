#!/usr/bin/env node
// lib/arithmetic
// Exact, bounded, four-operation arithmetic. No evaluation of user code.
function fraction(top, bottom = 1n) {
  if (bottom === 0n) throw new Error('除数不能是 0');
  if (bottom < 0n) return fraction(-top, -bottom);
  let a = top < 0n ? -top : top, b = bottom;
  while (b) [a, b] = [b, a % b];
  return [top / a, bottom / a];
}

function displayNumber([top, bottom]) {
  if (bottom === 1n) return String(top);
  // A long or recurring decimal is clearer in reduced fraction form.
  const sign = top < 0n ? '-' : '';
  const n = top < 0n ? -top : top;
  let tail = n % bottom, after = '';
  while (tail && after.length < 12) {
    tail *= 10n;
    after += String(tail / bottom);
    tail %= bottom;
  }
  return tail ? top + '/' + bottom : sign + n / bottom + '.' + after;
}

function calculate(input) {
  if (typeof input !== 'string' || input.length > 256) throw new Error('算式最多 256 个字符');
  const s = input.normalize('NFKC').trim()
    .replace(/^计算[：:]?\s*/u, '').replace(/\s*(?:[=]\s*)?[?]?\s*$/u, '')
    .replace(/[−–]/gu, '-').replace(/×/gu, '*').replace(/÷/gu, '/');
  if (!s.length || /[^0-9+\-*/().%\s]/u.test(s)) throw new Error('请用数字、四则运算、括号或百分号');
  const parts = s.match(/\d+(?:\.\d+)?|\.\d+|[^\s]/gu) || [];
  if (parts.length > 96) throw new Error('算式太长，请分段计算');
  const steps = [];
  let i = 0;
  function atom() {
    const token = parts[i++];
    let out;
    if (token === '+' || token === '-') {
      const [n, d] = atom();
      return [token === '-' ? -n : n, d];
    }
    if (token === '(') {
      out = expr(0);
      if (parts[i++] !== ')') throw new Error('括号不匹配');
    } else {
      if (!token || !/^(?:\d+\.)?\d+$|^\.\d+$/u.test(token)) throw new Error('缺少有效数字');
      const [whole, dec = ''] = token.split('.');
      if (whole.length + dec.length > 25) throw new Error('单个数字最多 25 位');
      out = fraction(BigInt(whole + dec), 10n ** BigInt(dec.length));
    }
    if (parts[i] === '%') {
      i++;
      const next = fraction(out[0], out[1] * 100n);
      steps.push(displayNumber(out) + '% = ' + displayNumber(next));
      out = next;
    }
    return out;
  }
  function expr(priority) {
    let left = atom();
    while (i < parts.length) {
      const op = parts[i];
      const strength = op === '+' || op === '-' ? 1 : op === '*' || op === '/' ? 2 : 0;
      if (strength <= priority) break;
      i++;
      const right = expr(strength);
      const [a, b] = left, [c, d] = right;
      const value = op === '+' ? fraction(a*d + b*c, b*d)
        : op === '-' ? fraction(a*d - b*c, b*d)
        : op === '*' ? fraction(a*c, b*d) : fraction(a*d, b*c);
      const operand = f => {
        const v = displayNumber(f);
        return v.startsWith('-') || v.includes('/') ? '(' + v + ')' : v;
      };
      const mark = op === '*' ? '×' : op === '/' ? '÷' : op;
      steps.push(operand(left) + ' ' + mark + ' ' + operand(right) + ' = ' + displayNumber(value));
      left = value;
    }
    return left;
  }
  const value = expr(0);
  if (i !== parts.length) throw new Error('运算符或小数点位置有误');
  return { value: displayNumber(value), steps };
}

function numericAnswerMatches(expected, input) {
  // For a manual answer accept a number, a fraction or a percentage, not
  // a copy of the original expression.
  const normalized = String(input).normalize('NFKC').trim().replace(/−/gu, '-');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:%|\s*\/\s*[+-]?\d+)?$/u.test(normalized)) return false;
  if (normalized === expected) return true;
  try { return calculate(normalized).value === expected; } catch { return false; }
}

// lib/questions
const MAX_QUESTIONS = 600;
const BANK_LIMIT = 1024 * 1024;
const LETTERS = 'ABCDEFGH';

function readRows(source, separator = ',') {
  const rows = [];
  let row = [], value = '', quoted = false, closed = false;
  function field() {
    row.push(value.trim());
    if (row.length > 32) throw new Error('每行最多 32 列');
    value = '';
    closed = false;
  }
  function finish() {
    field();
    if (row.some(Boolean)) rows.push(row);
    if (rows.length > MAX_QUESTIONS + 1) throw new Error('每组最多 600 题');
    row = [];
  }
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"') {
        if (source[i+1] === '"') { value += '"'; i++; }
        else { quoted = false; closed = true; }
      } else value += ch;
    } else if (ch === separator) field();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i+1] === '\n') i++;
      finish();
    } else if (closed && !/\s/u.test(ch)) throw new Error('引号结束后需要换行或分隔符');
    else if (ch === '"' && !value && !closed) quoted = true;
    else if (ch === '"') throw new Error('引号位置有误，字段内部的引号请写成两个');
    else if (!closed) value += ch;
  }
  if (quoted) throw new Error('题库有未配对的双引号');
  if (value || row.length || closed) finish();
  return rows;
}

const foldText = text => text.normalize('NFC').trim();
const punctuation = /[\s,，、;；|]+/gu;
function fieldText(value, name, limit, required = true) {
  if (value == null) value = '';
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
    throw new Error(name + '需要填文字或数字');
  }
  const text = foldText(String(value));
  if (!text && required) throw new Error('缺少' + name);
  if (text.length > limit) throw new Error(name + '超过 ' + limit + ' 个字符');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text) || !text.isWellFormed()) throw new Error(name + '含无效字符');
  return text;
}

function parseItem(item) {
  if (typeof item === 'string') item = { question: item };
  if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('需要题目对象');
  const question = fieldText(item.question ?? item.题目, '题目', 600);
  const explanation = fieldText(item.explanation ?? item.解析, '解析', 1500, false);
  const lesson = fieldText(item.lesson ?? item.课程, '课程', 255, false);
  const sourceOptions = item.options ?? item.选项 ?? [];
  if (!Array.isArray(sourceOptions) || sourceOptions.length > LETTERS.length) throw new Error('选项应为 2 至 8 项的数组');
  let options = sourceOptions.map(v => fieldText(v, '选项', 220));
  if (options.length === 1 || new Set(options).size !== options.length) throw new Error('选项数量不足或内容重复');
  let input = item.answer ?? item.答案;
  if (Array.isArray(input)) input = input.map(a => fieldText(a, '选项字母', 2)).join('');
  let answer = fieldText(input, '答案', 260, false);
  let kind, solved = false, steps = [];
  const recognize = answer.normalize('NFKC').toUpperCase();
  if (!options.length && /^(?:正确|错误|对|错|TRUE|FALSE|√|×)$/u.test(recognize)) {
    options = ['正确', '错误'];
    answer = /^(?:正确|对|TRUE|√)$/u.test(recognize) ? 'A' : 'B';
  }
  if (!answer) {
    if (!/[\d]/u.test(question.normalize('NFKC'))) throw new Error('需要参考答案，只有算术题可自动求解');
    let calculation;
    try { calculation = calculate(question); }
    catch (error) { throw new Error('未提供答案，且算式无法识别。' + error.message); }
    solved = true;
    steps = calculation.steps;
    if (options.length) {
      const matches = options.flatMap((o, i) => numericAnswerMatches(calculation.value, o) ? [LETTERS[i]] : []);
      if (matches.length !== 1) throw new Error('计算结果没有唯一对应的选项');
      answer = matches[0];
    } else answer = calculation.value;
  }
  if (options.length) {
    const keys = answer.normalize('NFKC').toUpperCase().replace(punctuation, '').split('');
    if (!keys.length || keys.some(x => !LETTERS.slice(0, options.length).includes(x))) {
      throw new Error('选择题答案应为有效的选项字母');
    }
    if (new Set(keys).size !== keys.length) throw new Error('答案里有重复选项');
    answer = keys.sort().join('');
    kind = keys.length > 1 ? 'multiple' : 'single';
  } else kind = solved ? 'math' : 'text';
  return { question, options, answer, kind, solved, explanation, steps, lesson };
}

function identity(q) {
  const normalized = q.options.length ? q.answer.split('').map(k => q.options[LETTERS.indexOf(k)]).sort() : q.answer;
  return JSON.stringify([q.lesson, q.question, [...q.options].sort(), normalized]);
}

function validateBank(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('题库为空');
  if (items.length > MAX_QUESTIONS) throw new Error('每组最多 600 题');
  const seen = new Map();
  return items.map((item, index) => {
    try {
      const q = parseItem(item);
      const key = JSON.stringify([q.lesson, q.question, [...q.options].sort()]);
      if (seen.has(key)) throw new Error('和第 ' + seen.get(key) + ' 题重复，请保留一份');
      seen.set(key, index + 1);
      return q;
    } catch (error) { throw new Error('第 ' + (index + 1) + ' 题：' + error.message); }
  });
}

function sourceQuestion(q) {
  const raw = { question: q.question };
  if (q.options.length) raw.options = q.options.slice();
  if (!q.solved) raw.answer = q.answer;
  if (q.explanation) raw.explanation = q.explanation;
  if (q.lesson) raw.lesson = q.lesson;
  return raw;
}

function tabular(data, separator) {
  const rows = readRows(data, separator);
  const header = rows.shift()?.map(n => n.normalize('NFKC').toLowerCase()) ?? [];
  if (header.some(n => !n) || new Set(header).size !== header.length) throw new Error('表头为空或有重复列');
  const fields = [['题目','question'], ['答案','answer'], ['解析','explanation'], ['课程','lesson']];
  const cols = fields.map(keys => {
    const hits = keys.map(k => header.indexOf(k)).filter(n => n >= 0);
    if (hits.length > 1) throw new Error('重复的字段：' + keys[0]);
    return hits[0] ?? -1;
  });
  if (cols[0] < 0) throw new Error('表格需要「题目」列');
  const recognized = new Set([...fields.flat(), ...LETTERS.toLowerCase()]);
  for (const key of header) if (!recognized.has(key)) throw new Error('不支持表头「' + key.slice(0, 24) + '」，可先下载模板');
  return rows.map((row, index) => {
    if (row.length > header.length) throw new Error('第 ' + (index + 1) + ' 题比表头多列，带逗号的内容请加双引号');
    const [question, answer, explanation, lesson] = cols.map(n => row[n] ?? '');
    const options = [...LETTERS.toLowerCase()].map(name => row[header.indexOf(name)] ?? '');
    while (options.length && !options.at(-1)) options.pop();
    return {question, answer, explanation, lesson, options};
  });
}

function parseBank(source) {
  if (typeof source !== 'string' || !source.trim()) throw new Error('请粘贴题目或选择题库文件');
  if (source.length > BANK_LIMIT || new TextEncoder().encode(source).length > BANK_LIMIT) throw new Error('题库文件最多 1 MiB');
  const text = source.replace(/^\ufeff/u, '').trim();
  let raw;
  if (text.startsWith('[') || text.startsWith('{')) {
    try { raw = JSON.parse(text); } catch { throw new Error('JSON 无法读取，请检查引号和逗号'); }
    if (!Array.isArray(raw)) raw = raw.questions;
  } else {
    const line = text.split(/\r?\n/u, 1)[0];
    if (line.includes('\t') || line.includes(',')) raw = tabular(text, line.includes('\t') ? '\t' : ',');
    else raw = text.split(/\r?\n/u).map(t => t.trim()).filter(Boolean);
  }
  return validateBank(raw);
}

function isRight(q, input) {
  if (q.kind === 'math') return numericAnswerMatches(q.answer, input);
  if (q.options.length) {
    const raw = Array.isArray(input) ? input.join('') : String(input);
    return raw.toUpperCase().replace(punctuation, '').split('').sort().join('') === q.answer;
  }
  return foldText(String(input)) === q.answer;
}

function answerText(q) {
  return q.options.length ? [...q.answer].map(c => c + '. ' + q.options[LETTERS.indexOf(c)]).join('、') : q.answer;
}

// lib/report
function parseResponses(source, questions) {
  if (typeof source!=='string' || new TextEncoder().encode(source).length > BANK_LIMIT) throw new Error('作答文件最大 1 MiB');
  const raw = source.replace(/^\ufeff/u,'');
  let entries;
  if (raw.trimStart().startsWith('[')) {
    try { entries = JSON.parse(raw); } catch { throw new Error('请提供有效的 JSON 作答数组'); }
  } else entries = raw.replace(/\r\n?/gu,'\n').replace(/\n$/u,'').split('\n');
  if (!Array.isArray(entries) || entries.length !== questions.length) {
    throw new Error('需要 '+questions.length+' 个作答位置，实际收到 '+entries.length+' 个。未作答请保留空行或填 null');
  }
  return entries.map((value,i)=>{
    if (value===null) return '';
    const error = msg=>new Error('第 '+(i+1)+' 个作答：'+msg);
    if (!['string','number','boolean'].includes(typeof value) || typeof value==='number' && !Number.isFinite(value)) {
      throw error('请填写文字、数字或选项字母');
    }
    const text = String(value).normalize('NFC').trim();
    if (text.length>260 || !text.isWellFormed() || /[\u0000-\u001f]/u.test(text)) throw error('答案过长或含无效字符');
    const q = questions[i];
    if (!text || !q.options.length) return text;
    const upper = text.normalize('NFKC').toUpperCase();
    if (q.options.length===2 && q.options[0]==='正确' && q.options[1]==='错误') {
      if (['对','正确','TRUE','√'].includes(upper)) return 'A';
      if (['错','错误','FALSE','×'].includes(upper)) return 'B';
    }
    const keys = upper.replace(/[\s,，、;；|]+/gu,'');
    if (!keys || (q.kind==='single' && keys.length!==1) || new Set(keys).size!==keys.length ||
      [...keys].some(k=>!LETTERS.slice(0,q.options.length).includes(k))) throw error('请填写有效选项字母');
    return keys.split('').sort().join('');
  });
}

function evaluateBank(questions, responses=null) {
  if (responses && responses.length!==questions.length) throw new Error('作答数量与题目不符');
  const summary = {total:questions.length, calculated:0, attempted:0, correct:0, wrong:0, skipped:0};
  const rows = questions.map((q,i)=>{
    const input = responses ? responses[i] : null;
    const correct = input ? isRight(q,input) : null;
    const status = responses===null ? 'demo' : !input ? 'skip' : correct?'correct':'wrong';
    if (q.solved) summary.calculated++;
    if (correct!==null) { summary.attempted++; summary[status]++; }
    else if (status==='skip') summary.skipped++;
    return {number:i+1,question:q.question, options:q.options,lesson:q.lesson,answer:q.answer,
      result:answerText(q),source:q.solved?'calculator':'key',input,status,correct,
      steps:q.steps,explanation:q.explanation};
  });
  return {mode:responses?'grade':'demo',summary,rows};
}

function reviewBank(questions, report) {
  if (report.mode!=='grade') throw new Error('整理错题需要提供作答文件');
  const items = questions.filter((_,i)=>report.rows[i].status==='wrong').map(sourceQuestion);
  return { questions:items };
}

function plain(value) {
  // Remove terminal control codes and bidirectional display overrides from human-readable reports.
  return String(value).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,' ');
}

function renderReport(report,format='text') {
  if (format==='json') return JSON.stringify(report,null,2);
  if (format!=='text' && format!=='md') throw new Error('输出格式应为 text、md 或 json');
  const md = format==='md';
  const s = report.summary;
  const title = report.mode==='grade'?'练习批改':'答案演示';
  const desc = report.mode==='grade'?'作答 '+s.attempted+' 题，答对 '+s.correct+' 题，答错 '+s.wrong+' 题，跳过 '+s.skipped+' 题。':
    '自动计算 '+s.calculated+' 题，按参考答案展示 '+(s.total-s.calculated)+' 题。演示不计分。';
  const lines = [(md?'# ':'')+title+' · '+s.total+' 题','',desc];
  for (const item of report.rows) {
    const mark = {wrong:'答错',correct:'答对',skip:'未作答',demo:item.source==='calculator'?'自动计算':'参考答案'}[item.status];
    lines.push('',(md?'## ':'')+'第 '+item.number+' 题 · '+mark,'');
    // Indented Markdown code blocks keep imported links and HTML inert.
    const body = [item.question];
    if (item.lesson) body.push('课程  '+item.lesson);
    for (let i=0;i<item.options.length;i++) body.push(LETTERS[i]+'. '+item.options[i]);
    if (item.input) body.push('作答  '+item.input);
    body.push('答案  '+item.result);
    body.push(...item.steps);
    if (item.explanation) body.push('解析  '+item.explanation);
    for (const line of plain(body.join('\n')).split('\n')) lines.push((md?'    ':'')+line);
  }
  return lines.join('\n');
}

import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';

const version = '0.1.0';
const help = `StudyLoop ${version}
  node studyloop.mjs BANK [--answers FILE] [--format text|md|json|review]
  node studyloop.mjs --help
  node studyloop.mjs --version

BANK 为 UTF-8 CSV、TSV、JSON 或每行一个算式的文本。
--answers 接受等长 JSON 数组或每行一个作答的文本。空行 / null 表示跳过。
--format review 只导出答错的题，全部答对时 questions 为空。
任一文件名可用 - 从标准输入读取。结果写到标准输出，文件不会被修改。`;

async function readInput(name) {
  const stream = name==='-'?process.stdin:createReadStream(name);
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size>BANK_LIMIT) throw new Error('每个输入最多 1 MiB');
    chunks.push(chunk);
  }
  try { return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)); }
  catch { throw new Error('请将输入另存为 UTF-8'); }
}

async function main() {
  const {values,positionals} = parseArgs({
    allowPositionals:true, strict:true, options:{
      help:{type:'boolean',short:'h'},version:{type:'boolean',short:'v'},
      answers:{type:'string',short:'a'},format:{type:'string',short:'f',default:'text'}
    }
  });
  if (values.help) return help;
  if (values.version) return version;
  if (positionals.length!==1 || !positionals[0]) throw new Error('请指定一个题库文件。用 --help 查看用法');
  if (!['text','md','json','review'].includes(values.format)) throw new Error('可选格式为 text、md、json、review');
  if (values.answers==='' || values.format==='review' && !values.answers) throw new Error('请使用 --answers 指定作答文件');
  if (values.answers==='-' && positionals[0]==='-') throw new Error('标准输入只能使用一次');
  const questions = parseBank(await readInput(positionals[0]));
  const answers = values.answers?parseResponses(await readInput(values.answers),questions):null;
  const report = evaluateBank(questions,answers);
  return values.format==='review'?JSON.stringify(reviewBank(questions,report),null,2):renderReport(report,values.format);
}

try { console.log(await main()); }
catch(error) {
  const message = error.code==='ENOENT'?'输入文件不存在':error.code==='EISDIR'?'输入路径应是文件':error.message;
  console.error('StudyLoop · '+message.replace(/[\u0000-\u001f\u007f-\u009f]/gu,' ').slice(0,360));
  process.exitCode = 1;
}
