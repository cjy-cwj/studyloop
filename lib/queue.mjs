export const FILE_TYPES = /\.(?:mp3|m4a|wav|ogg|oga|opus|flac|aac|mp4|m4v|webm|mov|ogv)$/iu;
export const MAX_MEDIA = 200;
export const PLAY_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];
export const FOLLOW_MODES = ['queue', 'practice', 'demo', 'stop'];

export function orderMedia(files) {
  const compare = new Intl.Collator('zh-Hans', { numeric: true, sensitivity: 'base' });
  return [...files].sort((a,b) => compare.compare(a.name, b.name));
}

export async function mediaEntry(file) {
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

export function mergeMedia(existing, additions) {
  const result = new Map(existing.map(i => [i.id, i]));
  for (const entry of additions) result.set(entry.id, entry);
  if (result.size > MAX_MEDIA) throw new Error('单个队列最多 200 个文件，请先移除不需要的项目');
  return [...result.values()];
}

export function recordPosition(state, id, position, duration, ended = false) {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) return false;
  if (!/^s[1-3]$/u.test(id) && !state.media.some(e => e.id === id)) return false;
  const bounded = Math.max(0, Math.min(position, duration));
  const old = state.marks[id];
  const complete = Boolean(old?.complete || (ended && bounded >= duration - 0.1));
  state.marks[id] = { position: bounded, duration, complete };
  return true;
}

export function resumeAt(mark, duration) {
  if (!mark || !Number.isFinite(duration) || duration <= 0 || Math.abs(duration - mark.duration) > 1) return 0;
  if (mark.position >= duration - 0.1) return 0;
  return Math.max(0, Math.min(mark.position, duration));
}

export function afterLesson(mode, hasQuestions, next) {
  if (mode === 'stop') return 'stop';
  if (hasQuestions && (mode === 'practice' || mode === 'demo')) return mode;
  return next ? 'next' : 'finish';
}

export function gate() {
  let epoch = 0;
  return { revoke: () => { epoch++; }, issue: () => {
    const mine = ++epoch;
    return () => epoch === mine;
  } };
}
