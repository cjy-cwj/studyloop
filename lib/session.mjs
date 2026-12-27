import { answerText, isRight, identity, LETTERS } from './questions.mjs';

export function isPending(record) {
  return record.tries > record.hits && record.streak < 2;
}

export function stats(records) {
  return records.reduce((sum, rec) => {
    sum.distinct++;
    sum.firstHits += Number(rec.firstHit);
    sum.answers += rec.tries;
    sum.correct += rec.hits;
    sum.pending += Number(isPending(rec));
    return sum;
  }, { distinct: 0, firstHits: 0, answers: 0, correct: 0, pending: 0 });
}

export function newPractice(items, token) {
  if (!Array.isArray(items) || !items.length) throw new Error('请选择有题目的题库');
  return { items, index: 0, token, responses: [] };
}

export function currentQuestion(session) {
  return session?.items[session.index];
}

// Each step has a single terminal state. Reading an answer is not a scored attempt.
export function respond(session, value, mode = 'manual') {
  if (!['manual', 'demo', 'skip'].includes(mode)) throw new Error('未知的做题方式');
  const q = currentQuestion(session);
  if (!q || session.responses[session.index]) return null;
  let pick = '';
  if (mode === 'manual') {
    pick = Array.isArray(value) ? value.slice().sort().join('') : String(value ?? '').trim();
    if (!pick) throw new Error(q.options.length ? '请先选择答案' : '请先写下答案');
    if (pick.length > 260) throw new Error('答案太长，请缩短到 260 个字符以内');
    if (!pick.isWellFormed()) throw new Error('答案含无效字符，请重新输入');
    if (q.options.length && ([...pick].some(k => !LETTERS.slice(0, q.options.length).includes(k)) ||
        (q.kind === 'single' && pick.length !== 1) || new Set(pick).size !== pick.length)) {
      throw new Error('请重新选择有效选项');
    }
  }
  const reply = {
    token: session.token + '.' + session.index, mode, pick,
    correct: mode === 'manual' ? isRight(q, pick) : null,
    answer: answerText(q), q
  };
  session.responses.push(reply);
  return reply;
}

export function advance(session) {
  if (session.responses[session.index]) session.index++;
  return currentQuestion(session);
}

export function practiceSummary(session) {
  const list = session.responses;
  return { attempted: list.filter(r => r.mode === 'manual').length,
    correct: list.filter(r => r.correct === true).length,
    shown: list.filter(r => r.mode === 'demo').length,
    skipped: list.filter(r => r.mode === 'skip').length };
}

export function saveResponse(records, response, now = Date.now(), lookup = null) {
  if (!response || response.mode !== 'manual') return false;
  const { q, correct, token, pick } = response;
  const key = identity(q);
  let rec = lookup ? lookup.get(key) : records.find(row => identity(row.q) === key);
  if (rec?.token === token) return false;
  if (rec && !Number.isSafeInteger(rec.tries+1)) throw new Error('这道题的作答次数已达上限，原记录已保留');
  if (!rec) {
    if (records.length >= 3000) throw new Error('记录已达 3000 题，请先备份并整理历史');
    rec = { q, firstHit: correct, hits: 0, tries: 0, streak: 0, lastWrong: '' };
    records.push(rec);
    lookup?.set(key, rec);
  }
  rec.q = q;
  rec.token = token;
  rec.lastAt = now;
  rec.tries++;
  if (correct) { rec.hits++; rec.streak++; }
  else {
    rec.streak = 0;
    rec.lastWrong = q.options.length ? [...pick].map(c => q.options[LETTERS.indexOf(c)]).join('、') : pick;
  }
  return true;
}

// Mutate a single storage draft. Skipped rows and replays of the same batch
// must have no effect on the learner's history.
export function recordBatch(records, questions, responses, batchId, now=Date.now()) {
  if (questions.length!==responses.length) throw new Error('作答数量与题目不符');
  const index = new Map(records.map(row=>[identity(row.q),row]));
  const group = newPractice(questions,batchId);
  let changed = false;
  for (const value of responses) {
    const reply = respond(group,value,value?'manual':'skip');
    if (saveResponse(records,reply,now,index)) changed = true;
    advance(group);
  }
  return changed;
}

// A lesson tag can be the file name or the name before the last extension.
// Untagged exercises are reserved for the end of a playlist.
export function linkedQuestions(items, lesson, final) {
  const key = s => s.normalize('NFC').trim().toLowerCase();
  const aliases = [key(lesson), key(lesson.replace(/\.[^./]+$/u, ''))];
  return items.filter(q => q.lesson ? aliases.includes(key(q.lesson)) : final);
}
