// Treat captions as local text. No browser track loader, external styles or HTML.
export const CAPTION_LIMIT = 1024 * 1024;
export const MAX_CUES = 5000;

function timestamp(part) {
  const m = /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)[.,](\d{3})$/u.exec(part);
  if (!m) return NaN;
  return ((+(m[1] || 0)*60 + +m[2])*60 + +m[3])*1000 + +m[4];
}

export function cueLabel(value) {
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
export function parseCaptions(input) {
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

export function cueIndex(cues) {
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

export function cueReport(cues,query='',format='text') {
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

export function cueClip(cue,duration,count) {
  if (![1,2,3,5].includes(count)) throw Error('请选择复听次数');
  if (!Number.isFinite(duration) || duration<=0) throw Error('等音视频加载完成后再复听');
  const start=cue.startMs/1000, end=Math.min(duration,cue.endMs/1000);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start<0 || start>=duration) throw Error('这句超出了课程时长，请核对字幕');
  if (end-start<0.199999) throw Error('这句不足 0.2 秒，请用时间按钮定位');
  return {start,end,count,pass:1};
}
