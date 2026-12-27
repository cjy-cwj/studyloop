import { BANK_LIMIT, MAX_QUESTIONS, promptKey, sourceQuestion } from './questions.mjs';

// Keep each standalone JSON bank within the input budget even if a shell
// appends CRLF and a UTF-8 BOM. Count encoded, escaped text, not characters.
export const PART_LIMIT = BANK_LIMIT - 5;
export function exerciseParts(questions) {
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

export function partFile(index,total) {
  if (!Number.isInteger(total) || total < 1 || total > 3000 ||
      !Number.isInteger(index) || index < 0 || index >= total) throw Error('分卷编号无效');
  const width = Math.max(2,String(total).length);
  return 'part-'+String(index+1).padStart(width,'0')+'-of-'+String(total).padStart(width,'0')+'.json';
}

export function renderReviewParts(questions,part) {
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
