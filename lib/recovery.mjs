import { MAX_MEDIA } from './queue.mjs';
import { identity } from './questions.mjs';
import { readState, MAX_STATE } from './store.mjs';

function recoveryCounts(s) {
  return {media:s.media.length,marks:Object.keys(s.marks).length,banks:s.banks.length,records:s.records.length};
}

export async function readBackupFile(file) {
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
export function recoveryPlan(live,raw) {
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
export function compareBackups(current,backup,format='text') {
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
