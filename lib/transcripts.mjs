import { CAPTION_LIMIT, parseCaptions } from './captions.mjs';

export const SUBTITLE_TYPE = /\.(?:srt|vtt)$/iu;
export const TRANSCRIPT_LIMIT = 5*CAPTION_LIMIT;

// Match only an unambiguous basename. In particular, do not guess by order,
// language suffix, directory, or shared episode number.
function stem(file) {
  const end=file.name.lastIndexOf('.');
  return file.name.slice(0,end<0?undefined:end).normalize('NFC').toLowerCase();
}

function groupByStem(list) {
  const groups=new Map();
  for (const file of list) {
    const key=stem(file);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(file);
  }
  return groups;
}

export function pairCaptions(tracks,files,attached) {
  const media=groupByStem(tracks);
  const captions=groupByStem(files);
  const work=[], skipped=[];
  for (const file of files) {
    const key=stem(file);
    const options=media.get(key) || [];
    let reason;
    if (!key || !options.length) reason='找不到同名课程';
    else if (options.length>1) reason='同名课程不止一讲';
    else if (captions.get(key).length>1) reason='有多份同名字幕';
    else if (attached.has(options[0].id)) reason='已有字幕，请手动更换';
    if (reason) skipped.push({name:file.name,reason});
    else work.push({file,id:options[0].id});
  }
  return {work,skipped};
}

export async function readTranscript(file,used=0) {
  if (!SUBTITLE_TYPE.test(file.name)) throw Error('请选择 .srt 或 .vtt 字幕文件');
  if (file.size>CAPTION_LIMIT) throw Error('字幕文件最多 1 MiB');
  if (used+file.size>TRANSCRIPT_LIMIT) throw Error('本页字幕合计最多 5 MiB。先移除不需要的字幕，再试一次。');
  let bytes;
  try {bytes=await file.arrayBuffer();}
  catch {throw Error('无法读取文件，请重新选择');}
  let raw;
  try {raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
  catch {throw Error('未能读出 UTF-8 字幕，请转换编码后再试');}
  return {cues:parseCaptions(raw),name:file.name,size:file.size};
}

export function occupiedTranscripts(attached,except) {
  let size=0;
  for (const [id,entry] of attached) if (id!==except) size+=entry.size;
  return size;
}

// Stage the complete batch before attaching it, so cancellation or a course
// switch cannot leave late reads associated with another queue.
export async function stageTranscripts(tracks,files,attached,isCurrent) {
  if (files.length>200) throw Error('一次最多选择 200 份字幕');
  const {work,skipped}=pairCaptions(tracks,files,attached);
  let used=occupiedTranscripts(attached);
  const added=new Map();
  for (const {file,id} of work) {
    if (!isCurrent()) return null;
    try {
      const item=await readTranscript(file,used);
      if (!isCurrent()) return null;
      added.set(id,item);
      used+=item.size;
    } catch (error) {
      skipped.push({name:file.name,reason:error.message});
    }
  }
  return isCurrent()?{added,skipped}:null;
}
