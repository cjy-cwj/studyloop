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

// Import permits one key per prompt, while history may retain different
// answer keys for the same prompt. Keep the export boundary in sync.
function promptKey(q) {
  return JSON.stringify([q.lesson, q.question, [...q.options].sort()]);
}

function validateBank(items) {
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

// lib/parts
// Keep each standalone JSON bank within the input budget even if a shell
// appends CRLF and a UTF-8 BOM. Count encoded, escaped text, not characters.
const PART_LIMIT = BANK_LIMIT - 5;
function exerciseParts(questions) {
  if (!Array.isArray(questions) || questions.length > 3000) throw Error('每次最多整理 3000 道练习');
  const encoder = new TextEncoder();
  const start = '{"questions":[', end = ']}';
  const fixed = start.length + end.length;
  const parts = [], seen = new Set();
  let first = 1, bytes = fixed, rows = [];
  function finish(reason) {
    if (!rows.length) return;
    const last = first + rows.length - 1;
    parts.push({first,last,bytes,reason,json:start+rows.join(',')+end});
    first = last + 1;
    bytes = fixed;
    seen.clear();
    rows = [];
  }
  for (const q of questions) {
    const key = promptKey(q);
    const row = JSON.stringify(sourceQuestion(q));
    const size = encoder.encode(row).byteLength;
    if (fixed + size > PART_LIMIT) throw Error('有单道题超过文件大小上限');
    if (seen.has(key)) finish('duplicate');
    else if (rows.length === MAX_QUESTIONS) finish('count');
    else if (bytes + 1 + size > PART_LIMIT) finish('size');
    bytes += size + Number(rows.length > 0);
    rows.push(row);
    seen.add(key);
  }
  finish('end');
  return parts;
}

function partFile(index,total) {
  if (!Number.isInteger(total) || total < 1 || total > 3000 ||
      !Number.isInteger(index) || index < 0 || index >= total) throw Error('分卷编号无效');
  const width = Math.max(2,String(total).length);
  return 'part-'+String(index+1).padStart(width,'0')+'-of-'+String(total).padStart(width,'0')+'.json';
}

function renderReviewParts(questions,part) {
  const parts = exerciseParts(questions);
  if (part === 'list') {
    const list = parts.map(({first,last,bytes},i)=>({number:i+1,first,last,bytes,file:partFile(i,parts.length)}));
    return JSON.stringify({questions:questions.length,parts:list},null,2);
  }
  if (part === undefined) {
    if (!parts.length) return '{"questions":[]}';
    if (parts.length > 1) throw Error('错题需分为 '+parts.length+' 份。先用 --part list 查看范围，再分别加 --part 1 至 --part '+parts.length+' 导出');
    return parts[0].json;
  }
  if (typeof part !== 'string' || !/^[1-9]\d{0,3}$/u.test(part) || Number(part) > parts.length) {
    throw Error(parts.length ? '请用 --part list 查看分卷，或填写 1 至 '+parts.length+' 的分卷编号' : '本次没有错题，无可导出的分卷');
  }
  return parts[Number(part)-1].json;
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

function reviewQuestions(questions, report) {
  if (report.mode!=='grade') throw new Error('整理错题需要提供作答文件');
  return questions.filter((_,i)=>report.rows[i].status==='wrong');
}

function reviewBank(questions, report) {
  return { questions:reviewQuestions(questions,report).map(sourceQuestion) };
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

// lib/queue
const FILE_TYPES = /\.(?:mp3|m4a|wav|ogg|oga|opus|flac|aac|mp4|m4v|webm|mov|ogv)$/iu;
const MAX_MEDIA = 200;
const PLAY_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
const FOLLOW_MODES = ['queue', 'practice', 'demo', 'stop'];

function orderMedia(files) {
  const compare = new Intl.Collator('zh-Hans', { numeric: true, sensitivity: 'base' });
  return [...files].sort((a,b) => compare.compare(a.name, b.name));
}

async function mediaEntry(file) {
  if (!file || !FILE_TYPES.test(file.name) || !file.size || file.name.length > 512) {
    throw new Error('无法识别媒体文件：' + (file?.name ?? '未知'));
  }
  if (!globalThis.crypto?.subtle) throw new Error('请在新版浏览器里打开离线版，或使用 HTTPS / localhost');
  // A bounded fingerprint for reconnecting files without persisting any media.
  const text = JSON.stringify([file.name, file.size, file.lastModified]);
  const width = 32768;
  const samples = file.size <= width * 3 ? [file] :
    [0, Math.floor((file.size - width) / 2), file.size - width].map(at => file.slice(at, at + width));
  const bytes = await new Blob([text, ...samples]).arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return { id: 'm-' + [...digest].map(n => n.toString(16).padStart(2,'0')).join(''),
    name: file.name, size: file.size, modified: file.lastModified };
}

function mergeMedia(existing, additions) {
  const result = new Map(existing.map(i => [i.id, i]));
  for (const entry of additions) result.set(entry.id, entry);
  if (result.size > MAX_MEDIA) throw new Error('单个队列最多 200 个文件，请先移除不需要的项目');
  return [...result.values()];
}

function recordPosition(state, id, position, duration, ended = false) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) return false;
  if (!/^s[1-3]$/u.test(id) && !state.media.some(e => e.id === id)) return false;
  const bounded = Math.max(0, Math.min(position, duration));
  const old = state.marks[id];
  const complete = Boolean(old?.complete || (ended && bounded >= duration - 0.1));
  state.marks[id] = { position: bounded, duration, complete };
  return true;
}

function resumeAt(mark, duration) {
  if (!mark || !Number.isFinite(duration) || duration <= 0 || Math.abs(duration - mark.duration) > 1) return 0;
  if (mark.position >= duration - 0.1) return 0;
  return Math.max(0, Math.min(mark.position, duration));
}

function afterLesson(mode, hasQuestions, next) {
  if (mode === 'stop') return 'stop';
  if (hasQuestions && (mode === 'practice' || mode === 'demo')) return mode;
  return next ? 'next' : 'finish';
}

function gate() {
  let epoch = 0;
  return { revoke: () => { epoch++; }, issue: () => {
    const mine = ++epoch;
    return () => epoch === mine;
  } };
}

// lib/store
const STORAGE_KEY = 'studyloop.local.v1';
const MAX_STATE = 4700000;

function blankState() {
  return { format: 'StudyLoop/1', rev: 0, media: [], marks: {}, records: [], banks: [],
    current: { intro: 's1', local: '', shelf: 'intro', bank: 'intro' },
    settings: { rate: 1, follow: 'queue', explain: 6 } };
}

const requireValid = flag => { if (!flag) throw new Error('备份内容不完整或版本不匹配'); };
const finite = value => Number.isFinite(value) && value >= 0;
const integer = value => Number.isSafeInteger(value) && value >= 0;
const string = (value,max) => typeof value === 'string' && value.length <= max && value.isWellFormed();
const items = (input,max) => { requireValid(Array.isArray(input) && input.length <= max); return input; };
function storedQuestion(q) {
  if (q?.solved !== true) return q;
  requireValid(Array.isArray(q.options) && typeof q.question==='string');
  return sourceQuestion(q);
}
const validateItem = q => validateBank([storedQuestion(q)])[0];

function readState(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_STATE) throw new Error('备份过大，请使用本应用导出的 JSON 文件');
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error('备份不是有效的 JSON 文件'); }
  requireValid(data?.format === 'StudyLoop/1' && data.current && data.settings && data.marks &&
    !Array.isArray(data.marks) && typeof data.marks === 'object' && integer(data.rev));
  const state = blankState();
  state.rev = data.rev;
  const ids = new Set(['s1','s2','s3']);
  for (const e of items(data.media, MAX_MEDIA)) {
    requireValid(e && string(e.id, 66) && /^m-[a-f0-9]{64}$/u.test(e.id) && !ids.has(e.id) &&
      string(e.name,512) && FILE_TYPES.test(e.name) && integer(e.size) && e.size > 0 && Number.isSafeInteger(e.modified));
    ids.add(e.id);
    state.media.push({id:e.id, name:e.name, size:e.size, modified:e.modified});
  }
  for (const [id,mark] of Object.entries(data.marks)) {
    requireValid(ids.has(id) && mark && finite(mark.position) && finite(mark.duration) &&
      mark.duration > 0 && mark.position <= mark.duration && typeof mark.complete === 'boolean');
    state.marks[id] = {position:mark.position, duration:mark.duration, complete:mark.complete};
  }
  const bankIds = new Set(['intro','math']);
  for (const bank of items(data.banks,20)) {
    requireValid(bank && string(bank.id,80) && /^b-[a-z0-9-]+$/u.test(bank.id) && !bankIds.has(bank.id) &&
      string(bank.name,100) && bank.name.trim());
    const questions = validateBank(items(bank.questions,600).map(storedQuestion));
    state.banks.push({id:bank.id, name:bank.name, questions});
    bankIds.add(bank.id);
  }
  const seen = new Set();
  for (const r of items(data.records,3000)) {
    requireValid(r && integer(r.hits) && integer(r.tries) && r.tries > 0 && r.hits <= r.tries &&
      typeof r.firstHit === 'boolean' && (r.firstHit ? r.hits > 0 : r.tries > r.hits) &&
      integer(r.streak) && r.streak <= r.hits && integer(r.lastAt) && string(r.token,150) && string(r.lastWrong,2000));
    const q = validateItem(r.q);
    const id = identity(q);
    requireValid(!seen.has(id));
    seen.add(id);
    state.records.push({q, tries:r.tries, hits:r.hits, streak:r.streak, lastAt:r.lastAt,
      lastWrong:r.lastWrong, token:r.token, firstHit:r.firstHit});
  }
  const { intro, local, shelf, bank } = data.current, { rate, follow, explain } = data.settings;
  requireValid(['s1','s2','s3'].includes(intro) && (local === '' || state.media.some(o => o.id === local))
    && ['intro','local'].includes(shelf) && bankIds.has(bank)
    && PLAY_RATES.includes(rate) && FOLLOW_MODES.includes(follow) && [3,6,10].includes(explain));
  state.current = {intro,local,shelf,bank};
  state.settings = {rate,follow,explain};
  return state;
}

function addBank(state, bank) {
  if (state.banks.length >= 20) throw new Error('已有 20 个题库，请先备份并移除不用的题库');
  if (state.banks.some(row => row.name === bank.name)) throw new Error('已有同名题库，请改用其他名称');
  state.banks.push(bank);
  state.current.bank = bank.id;
}

// Re-read under a Web Lock before every mutation. Commit to storage before
// replacing the in-memory snapshot, so a quota error preserves the prior data.
function createStore(storage, lock = job => job()) {
  let state = blankState(), raw = null;
  function refresh() {
    const saved = storage.getItem(STORAGE_KEY);
    if (saved === raw) return false;
    state = saved == null ? blankState() : readState(saved);
    raw = saved;
    return true;
  }
  refresh();
  function change(edit) {
    return lock(() => {
      refresh();
      const draft = structuredClone(state);
      if (edit(draft) === false) return false;
      draft.rev = state.rev + 1;
      if (!Number.isSafeInteger(draft.rev)) throw Error('记录版本已达上限，请先下载备份。原记录已保留');
      const next = JSON.stringify(draft);
      if (next.length > MAX_STATE) throw new Error('本机记录已接近上限，原记录已保留。请备份后整理题库');
      if (storage.getItem(STORAGE_KEY) !== raw) throw new Error('记录刚在其他页面更新，请重试');
      try { storage.setItem(STORAGE_KEY, next); }
      catch { throw new Error('本机存储空间不足或不可写，原记录已保留。请先备份'); }
      raw = next;
      state = draft;
      return true;
    });
  }
  return { get: () => state, refresh, change };
}

// lib/recovery
function recoveryCounts(s) {
  return {media:s.media.length,marks:Object.keys(s.marks).length,banks:s.banks.length,records:s.records.length};
}

async function readBackupFile(file) {
  if (!Number.isSafeInteger(file?.size) || file.size<=0 || file.size>MAX_STATE*3) {
    throw Error('备份为空或过大，请选择 StudyLoop 导出的 JSON');
  }
  const bytes=await file.arrayBuffer();
  if (bytes.byteLength!==file.size) throw Error('文件读取不完整，请重新选择');
  try { return new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
  catch { throw Error('备份文件需要 UTF-8 编码'); }
}

// Compare the exact state the user reviewed, not just the revision counter.
// Another tab can clear storage and subsequently reach the same revision.
function recoveryPlan(live,raw) {
  const source=readState(raw);
  const original=JSON.stringify(live);
  const local=readState(original);
  const extra={media:[],marks:{},banks:[],records:[]};
  const mismatched=new Set();
  const byId=new Map(local.media.map(m=>[m.id,m]));
  for (const media of source.media) {
    const hit=byId.get(media.id);
    if (!hit) extra.media.push(media);
    else if (hit.name!==media.name || hit.size!==media.size || hit.modified!==media.modified) {
      mismatched.add(media.id);
    }
  }
  for (const [id,mark] of Object.entries(source.marks)) {
    if (!mismatched.has(id) && !Object.hasOwn(local.marks,id)) extra.marks[id]=mark;
  }

  const nameKey=name=>name.trim().normalize('NFC');
  const byBankId=new Map(local.banks.map(b=>[b.id,b]));
  const byName=new Map(local.banks.map(b=>[nameKey(b.name),b]));
  const conflicts=[];
  for (const bank of source.banks) {
    const key=nameKey(bank.name);
    const idHit=byBankId.get(bank.id), nameHit=byName.get(key);
    if (idHit || nameHit) {
      const hit=idHit || nameHit;
      if ((idHit && nameHit && idHit!==nameHit) || key!==nameKey(hit.name) ||
          JSON.stringify(hit.questions)!==JSON.stringify(bank.questions)) conflicts.push(bank.name);
      continue;
    }
    extra.banks.push(bank);
    byBankId.set(bank.id,bank);
    byName.set(key,bank);
  }
  const seen=new Set(local.records.map(r=>identity(r.q)));
  for (const rec of source.records) {
    if (!seen.has(identity(rec.q))) extra.records.push(rec);
  }
  const counts={local:recoveryCounts(local),backup:recoveryCounts(source),add:recoveryCounts(extra)};
  const version=local.rev+1;
  function checkDraft(draft) {
    if (JSON.stringify(draft)!==original) throw Error('预览后本机记录已更新。请重新选择备份，再核对一次。');
  }
  function fits(candidate) {
    if (!Number.isSafeInteger(version)) return '当前版本计数过大，请先下载本机备份';
    if (JSON.stringify({...candidate,rev:version}).length>MAX_STATE) return '超出本机记录大小限制';
    return '';
  }
  const replacementProblem=fits(source);
  function select(selected) {
    // Omitted or malformed fields must never turn on an unselected category.
    const media=selected?.media===true, banks=selected?.banks===true, records=selected?.records===true;
    const additions={
      media:media?extra.media:[],marks:media?extra.marks:{},
      banks:banks?extra.banks:[],records:records?extra.records:[]
    };
    const add=recoveryCounts(additions);
    const next={...local,media:[...local.media,...additions.media],marks:{...local.marks,...additions.marks},
      banks:[...local.banks,...additions.banks],records:[...local.records,...additions.records]};
    let problem='';
    if (!Object.values(add).some(n=>n>0)) problem='所选内容没有可补入的新记录';
    else if (next.media.length>MAX_MEDIA) problem='合计超过 200 个媒体引用';
    else if (next.banks.length>20) problem='合计超过 20 个自建题库';
    else if (next.records.length>3000) problem='合计超过 3000 道已练习题目';
    else problem=fits(next);
    return {add,problem,apply(draft) {
      checkDraft(draft);
      if (problem) throw Error(problem);
      // Preserve the current course, playback rules, active bank and every
      // existing record. Nothing is written until the store commits the draft.
      const patch=structuredClone(additions);
      draft.media.push(...patch.media);
      Object.assign(draft.marks,patch.marks);
      draft.banks.push(...patch.banks);
      draft.records.push(...patch.records);
      return true;
    }};
  }
  function replace(draft) {
    checkDraft(draft);
    if (replacementProblem) throw Error(replacementProblem);
    Object.assign(draft,structuredClone(source),{rev:local.rev});
    return true;
  }
  return {counts,conflicts,blockedMedia:mismatched.size,select,replace,replacementProblem};
}

// Only aggregate numbers and a fixed capacity message can leave the CLI.
// Do not print filenames, bank titles, timestamps, prompts or answers.
function compareBackups(current,backup,format='text') {
  if(!['text','json'].includes(format)) throw Error('比较备份只支持 text 或 json');
  let plan;
  try {
    plan=recoveryPlan(readState(current),backup);
  } catch {
    throw Error('请使用两份完整、有效的 StudyLoop 备份');
  }
  const all=plan.select({media:true,banks:true,records:true});
  const result={counts:plan.counts,bankConflicts:plan.conflicts.length,mediaConflicts:plan.blockedMedia,
    canAddAll:!all.problem,notice:all.problem};
  if (format==='json') return JSON.stringify(result,null,2);
  const fields=[['media','媒体引用'],['marks','课程断点'],['banks','自建题库'],['records','已练题目']];
  const lines=['只读比较 · 将第二份补入第一份','项目\t第一份\t第二份\t可新增'];
  for(const [key,label] of fields) lines.push([label,plan.counts.local[key],plan.counts.backup[key],all.add[key]].join('\t'));
  lines.push('跳过的冲突项为 '+result.bankConflicts+' 个题库、'+result.mediaConflicts+' 个媒体引用。');
  lines.push((all.problem || '全部所选内容在应用的容量限制内')+'。未改动文件。');
  return lines.join('\n');
}

// lib/captions
// Treat captions as local text. No browser track loader, external styles or HTML.
const CAPTION_LIMIT = 1024 * 1024;
const MAX_CUES = 5000;

function timestamp(part) {
  const m = /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/u.exec(part);
  if (!m) return NaN;
  return ((+(m[1] || 0)*60 + +m[2])*60 + +m[3])*1000 + +m[4];
}

function cueLabel(value) {
  const ms = Math.max(0,Math.round(value));
  const fields = [Math.floor(ms/60000)%60,Math.floor(ms/1000)%60];
  if (ms>=3600000) fields.unshift(Math.floor(ms/3600000));
  return fields.map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(ms%1000).padStart(3,'0');
}

function captionText(value) {
  const entities = {amp:'&',lt:'<',gt:'>',nbsp:' ',quot:'"',apos:"'"};
  return value
    .replace(/<\/?(?:b|i|u|c|ruby|rt|v|lang)(?:[ .\t][^<>\n]{0,120})?>/giu,'')
    .replace(/<(?:\d{1,3}:)?\d\d:\d\d\.\d{3}>/gu,'')
    .replace(/&(amp|lt|gt|nbsp|quot|apos);/gu,(_,name)=>entities[name])
    .replace(/\s+/gu,' ').trim();
}

// Times stay in integer milliseconds until the player seeks.
function parseCaptions(input) {
  if (typeof input !== 'string') throw Error('请提供 UTF-8 字幕文本');
  if (input.length>CAPTION_LIMIT || new TextEncoder().encode(input).length>CAPTION_LIMIT) throw Error('字幕最多 1 MiB');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(input)) throw Error('字幕含有控制字符，请另存为 UTF-8 文本');
  const raw = input.replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n').trim();
  const blocks = raw.split(/\n(?:[ \t]*\n)+/u);
  const vtt = /^WEBVTT(?:[ \t\n]|$)/u.test(raw);
  if (vtt) {
    if (blocks[0].includes('-->')) throw Error('WEBVTT 文件头和第一句之间需要空行');
    blocks.shift();
  }
  const cues = [];
  for (let i=0;i<blocks.length;i++) {
    const fail = reason => { throw Error('第 '+(i+1)+' 段字幕'+reason); };
    const block = blocks[i].trim();
    if (!block) continue;
    if (vtt && (/^NOTE(?:[ \t\n]|$)/u.test(block) || /^(?:STYLE|REGION)(?:\n|$)/u.test(block))) continue;
    const lines = block.split('\n');
    const at = lines[0].includes('-->') ? 0 : 1;
    if (at && !vtt && !/^\d+$/u.test(lines[0].trim())) fail('缺少时间行或序号');
    const line = lines[at]?.trim() || '';
    const timing = /^(\S+)[ \t]+-->[ \t]+(\S+)(?:[ \t]+(.*))?$/u.exec(line);
    if (!timing || timing[3]?.includes('-->')) fail('时间行无效，请使用 00:00:01,000 --> 00:00:03,000');
    const startMs = timestamp(timing[1]), endMs = timestamp(timing[2]);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) fail('时间无效，请检查分、秒和三位毫秒');
    if (endMs<=startMs) fail('结束时间必须晚于开始时间');
    const body = lines.slice(at+1).join('\n');
    if (/^[ \t]*\d[\d:,.]*[ \t]+-->/mu.test(body)) fail('和下一段之间需要空行');
    const text = captionText(body);
    if (!text) fail('缺少文字');
    if (text.length>2000) fail('文字过长，单段最多 2000 个字符');
    cues.push({startMs,endMs,text});
    if (cues.length>MAX_CUES) throw Error('最多导入 5000 句字幕');
  }
  if (!cues.length) throw Error('没有找到可用字幕，请选择 SRT 或 WebVTT 文件');
  return cues.sort((a,b)=>a.startMs-b.startMs);
}

const normalizeCue = s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();

function cueIndex(cues) {
  const searchable = cues.map(c=>normalizeCue(c.text));
  // A later, shorter cue may finish while an older line is still active.
  const lastEnd = [];
  for (const cue of cues) lastEnd.push(Math.max(lastEnd.at(-1) || 0,cue.endMs));
  function active(ms) {
    if (!Number.isFinite(ms) || ms<0) return -1;
    let lo=0, hi=cues.length;
    while (lo<hi) {
      const mid = (lo+hi)>>>1;
      if (cues[mid].startMs<=ms) lo=mid+1; else hi=mid;
    }
    for (let i=lo-1;i>=0 && ms<lastEnd[i];i--) if (ms<cues[i].endMs) return i;
    return -1;
  }
  function find(query='') {
    if (typeof query !== 'string' || query.length>128) throw Error('字幕搜索词最多 128 个字符');
    const keys = normalizeCue(query).split(' ').filter(Boolean);
    const hits = [];
    searchable.forEach((s,i)=>{ if(keys.every(t=>s.includes(t))) hits.push(i); });
    return hits;
  }
  return {active,find};
}

function cueReport(cues,query='',format='text') {
  const matches = cueIndex(cues).find(query).map(i=>cues[i]);
  if (format==='json') return JSON.stringify({total:cues.length,matched:matches.length,cues:matches},null,2);
  if (!['text','md'].includes(format)) throw Error('字幕只支持 text、md、json');
  const md = format==='md';
  const header = '字幕摘录 · '+matches.length+' / '+cues.length+' 句';
  const lines = matches.map(c=>{
    const range = cueLabel(c.startMs)+' – '+cueLabel(c.endMs);
    if (!md) return range+'  '+c.text;
    const safe = c.text.replace(/[\\`*_[\]~<>|&!]/gu,'\\$&');
    return '- **'+range+'**  '+safe;
  });
  return [(md?'# ':'')+header,'',...lines].join('\n').trimEnd();
}

function cueClip(cue,duration,count) {
  if (![1,2,3,5].includes(count)) throw Error('请选择复听次数');
  if (!Number.isFinite(duration) || duration<=0) throw Error('等音视频加载完成后再复听');
  const start=cue.startMs/1000, end=Math.min(duration,cue.endMs/1000);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start<0 || start>=duration) throw Error('这句超出了课程时长，请核对字幕');
  if (end-start<0.199999) throw Error('这句不足 0.2 秒，请用时间按钮定位');
  return {start,end,count,pass:1};
}

// lib/cloze
// Match the exact words supplied by the learner. Keep the original cue as
// the answer explanation and never invent a missing line or a distractor.
function captionQuestions(cues,terms) {
  if (!Array.isArray(terms) || terms.length<2 || terms.length>8) throw Error('请选择 2 至 8 个词，每行写一个');
  const words=terms.map((raw,i)=>{
    const word=typeof raw==='string'?raw.trim().normalize('NFC'):'';
    if (!word || word.length>60 || !word.isWellFormed() || /[\0-\x1f\x7f-\x9f]/u.test(word) || !/[\p{L}\p{N}]/u.test(word)) {
      throw Error('第 '+(i+1)+' 个词需要包含文字或数字，最长 60 个字符');
    }
    return word;
  });
  const folded=words.map(w=>w.normalize('NFKC').toLowerCase());
  for (let i=0;i<words.length;i++) {
    for (let j=0;j<i;j++) {
      if (folded[i].includes(folded[j]) || folded[j].includes(folded[i])) throw Error('第 '+(j+1)+' 和第 '+(i+1)+' 个词重复或互相包含，请换一个词');
    }
  }

  const source=cues.map(c=>c.text.normalize('NFC'));
  const choices=words.map((word,i)=>{
    const matches=[];
    for (let j=0;j<source.length;j++) {
      const text=source[j];
      if (!text.includes(word) || text.length>540 || text.includes('____')) continue;
      const rest=text.replaceAll(word,'');
      if (!/[\p{L}\p{N}]/u.test(rest) || rest.toLowerCase().includes(word.toLowerCase())) continue;
      matches.push(j);
    }
    if (!matches.length) throw Error('第 '+(i+1)+' 个词找不到合适的原句。请核对大小写，选有上下文的短句');
    return matches;
  });
  // If two words share a line, try to move the earlier choice to another
  // matching cue before asking the learner to pick different words.
  const used = new Map();
  function fit(i,tried) {
    for (const row of choices[i]) {
      if (tried.has(row)) continue;
      tried.add(row);
      if (!used.has(row) || fit(used.get(row),tried)) {
        used.set(row,i);
        return true;
      }
    }
    return false;
  }
  for (let i=0;i<words.length;i++) {
    if (!fit(i,new Set())) throw Error('找不到足够多的不同原句。请从另一句字幕选词，每句只出一题');
  }
  const blanks = [...used.entries()].sort(([a],[b])=>a-b);
  const items=blanks.map(([row,i])=>{
    const cue=cues[row], original=source[row], word=words[i];
    const when=cueLabel(cue.startMs);
    const question='根据 '+when+' 的字幕补全原句。'+original.replaceAll(word,'____');
    const explanation='原句（'+when+' – '+cueLabel(cue.endMs)+'）'+original;
    return {question,answer:LETTERS[i],options:words.slice(),explanation};
  });
  return validateBank(items);
}

import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';

const version = '0.3.0';
const help = `StudyLoop ${version}
  node studyloop.mjs BANK [--answers FILE] [--format text|md|json|review] [--part list|N]
  node studyloop.mjs --captions FILE [--find WORDS] [--format text|md|json]
  node studyloop.mjs --captions FILE --term WORD --term WORD [--term WORD] --format json
  node studyloop.mjs --compare-backups CURRENT BACKUP [--format text|json]
  node studyloop.mjs --help
  node studyloop.mjs --version

BANK 为 UTF-8 CSV、TSV、JSON 或每行一个算式的文本。
--answers 接受等长 JSON 数组或每行一个作答的文本。空行 / null 表示跳过。
--format review 只导出答错的题，全部答对时 questions 为空。
--part list 列出错题分卷和范围，--part 1 只导出第一份。仅适用于 --format review。
--captions 读取 UTF-8 SRT 或 WebVTT，--find 按同一句中所有关键词匹配。可用 - 表示标准输入。
--term 指定 2 至 8 个字幕原词，为每个词选一句字幕，输出可导入的选择题 JSON。
--compare-backups 只读比较两份 StudyLoop 备份。按向第一份补入第二份的方向统计，已有记录以第一份为准。
任一文件名可用 - 从标准输入读取。结果写到标准输出，文件不会被修改。`;

async function readInput(name,limit=BANK_LIMIT) {
  const stream = name==='-'?process.stdin:createReadStream(name);
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size>limit) throw new Error(limit===BANK_LIMIT?'每个输入最多 1 MiB':'备份过大');
    chunks.push(chunk);
  }
  try { return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)); }
  catch { throw new Error('请将输入另存为 UTF-8'); }
}

async function main() {
  const {values,positionals} = parseArgs({
    allowPositionals:true, strict:true, options:{
      help:{type:'boolean',short:'h'},version:{type:'boolean',short:'v'},
      captions:{type:'string'},find:{type:'string'},term:{type:'string',multiple:true},
      answers:{type:'string',short:'a'},format:{type:'string',short:'f',default:'text'},part:{type:'string'},
      'compare-backups':{type:'boolean'}
    }
  });
  if (values.help) return help;
  if (values.version) return version;
  if (values['compare-backups']) {
    if (positionals.length!==2 || positionals.some(f=>!f) || positionals.every(f=>f==='-') ||
        ['part','answers','captions','term','find'].some(k=>values[k]!==undefined) ||
        !['text','json'].includes(values.format)) {
      throw Error('请用 --compare-backups 当前.json 备份.json，可选 --format text 或 json。标准输入只能使用一次');
    }
    const input=[];
    for(const path of positionals) {
      try { input.push(await readInput(path,MAX_STATE*3)); }
      catch { throw Error('无法读取第 '+(input.length+1)+' 份备份，请检查文件、大小和 UTF-8 编码'); }
    }
    return compareBackups(input[0],input[1],values.format);
  }
  if (values.part!==undefined && (values.captions!==undefined || values.format!=='review')) {
    throw Error('--part 仅适用于题库批改的 --format review');
  }
  if (values.captions!==undefined) {
    if (!values.captions || positionals.length || values.answers!==undefined) throw Error('字幕模式请只指定一个字幕文件，不可同时指定题库或作答');
    if (!['text','md','json'].includes(values.format)) throw Error('字幕只支持 text、md、json');
    if (values.term) {
      if (values.format!=='json' || values.find!==undefined) throw Error('字幕出题请使用 --format json，不可同时使用 --find');
      const items=captionQuestions(parseCaptions(await readInput(values.captions)),values.term);
      return JSON.stringify({questions:items.map(sourceQuestion)},null,2);
    }
    return cueReport(parseCaptions(await readInput(values.captions)),values.find,values.format);
  }
  if (values.find!==undefined || values.term) throw Error('请使用 --captions 指定字幕文件');
  if (positionals.length!==1 || !positionals[0]) throw new Error('请指定一个题库文件。用 --help 查看用法');
  if (!['text','md','json','review'].includes(values.format)) throw new Error('可选格式为 text、md、json、review');
  if (values.answers==='' || values.format==='review' && !values.answers) throw new Error('请使用 --answers 指定作答文件');
  if (values.answers==='-' && positionals[0]==='-') throw new Error('标准输入只能使用一次');
  const questions = parseBank(await readInput(positionals[0]));
  const answers = values.answers?parseResponses(await readInput(values.answers),questions):null;
  const report = evaluateBank(questions,answers);
  if (values.format==='review') {
    return renderReviewParts(reviewQuestions(questions,report),values.part);
  }
  return renderReport(report,values.format);
}

try { console.log(await main()); }
catch(error) {
  const message = error.code==='ENOENT'?'输入文件不存在':error.code==='EISDIR'?'输入路径应是文件':error.message;
  console.error('StudyLoop · '+message.replace(/[\u0000-\u001f\u007f-\u009f]/gu,' ').slice(0,360));
  process.exitCode = 1;
}
