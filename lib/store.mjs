import { validateBank, sourceQuestion, identity } from './questions.mjs';
import { MAX_MEDIA, FOLLOW_MODES, PLAY_RATES, FILE_TYPES } from './queue.mjs';

export const STORAGE_KEY = 'studyloop.local.v1';
export const MAX_STATE = 4700000;

export function blankState() {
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

export function readState(raw) {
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

export function addBank(state, bank) {
  if (state.banks.length >= 20) throw new Error('已有 20 个题库，请先备份并移除不用的题库');
  if (state.banks.some(row => row.name === bank.name)) throw new Error('已有同名题库，请改用其他名称');
  state.banks.push(bank);
  state.current.bank = bank.id;
}

// Re-read under a Web Lock before every mutation. Commit to storage before
// replacing the in-memory snapshot, so a quota error preserves the prior data.
export function createStore(storage, lock = job => job()) {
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
