import { calculate, numericAnswerMatches } from './arithmetic.mjs';

export const MAX_QUESTIONS = 600;
export const BANK_LIMIT = 1024 * 1024;
export const LETTERS = 'ABCDEFGH';

export function readRows(source, separator = ',') {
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

export function identity(q) {
  const normalized = q.options.length ? q.answer.split('').map(k => q.options[LETTERS.indexOf(k)]).sort() : q.answer;
  return JSON.stringify([q.lesson, q.question, [...q.options].sort(), normalized]);
}

// Import permits one key per prompt, while history may retain different
// answer keys for the same prompt. Keep the export boundary in sync.
export function promptKey(q) {
  return JSON.stringify([q.lesson, q.question, [...q.options].sort()]);
}

export function validateBank(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('题库为空');
  if (items.length > MAX_QUESTIONS) throw new Error('每组最多 600 题');
  const seen = new Map();
  return items.map((item, index) => {
    try {
      const q = parseItem(item);
      const key = promptKey(q);
      if (seen.has(key)) throw new Error('和第 ' + seen.get(key) + ' 题重复，请保留一份');
      seen.set(key, index + 1);
      return q;
    } catch (error) { throw new Error('第 ' + (index + 1) + ' 题：' + error.message); }
  });
}

export function sourceQuestion(q) {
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

export function parseBank(source) {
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

export function isRight(q, input) {
  if (q.kind === 'math') return numericAnswerMatches(q.answer, input);
  if (q.options.length) {
    const raw = Array.isArray(input) ? input.join('') : String(input);
    return raw.toUpperCase().replace(punctuation, '').split('').sort().join('') === q.answer;
  }
  return foldText(String(input)) === q.answer;
}

export function answerText(q) {
  return q.options.length ? [...q.answer].map(c => c + '. ' + q.options[LETTERS.indexOf(c)]).join('、') : q.answer;
}
