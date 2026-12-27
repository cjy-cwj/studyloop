import { node, group, btn } from './dom.mjs';
import { recoveryPlan } from '../lib/recovery.mjs';
import { blankState } from '../lib/store.mjs';
import { validateBank } from '../lib/questions.mjs';
import { recordBatch } from '../lib/session.mjs';
import { recordPosition } from '../lib/queue.mjs';

export function sampleRecovery() {
  const current=blankState(), old=blankState();
  const mixed=validateBank(['10 + 2','20 ÷ 4','9 - 3']);
  current.banks.push({id:'b-home',name:'周一练习',questions:mixed.slice(0,1)});
  old.banks.push({id:'b-other',name:'周一练习',questions:mixed.slice(0,2)},
    {id:'b-second',name:'周二练习',questions:mixed.slice(2)});
  recordBatch(current.records,mixed.slice(0,1),['12'],'a',1);
  recordBatch(old.records,mixed,['11','5','8'],'b',2);
  recordPosition(current,'s1',8,24);
  recordPosition(old,'s1',4,24);
  recordPosition(old,'s2',5,24);
  return {current,old};
}

export function previewRecovery(raw,{db,show,close,backup,onMerge,onRestore,temporary,notice,example,openData}) {
  const before=example || db.get();
  const plan=recoveryPlan(before,raw);
  const {counts,conflicts,blockedMedia}=plan;
  const choices={media:true,banks:true,records:true};
  const hasMedia=Boolean(counts.local.media || counts.backup.media);
  const keys=hasMedia?['media','marks','banks','records']:['marks','banks','records'];
  const names={media:'媒体引用',marks:'课程断点',banks:'自建题库',records:'练习记录'};
  const sizeText=values=>keys.map(k=>values[k]+' '+({media:'个媒体引用',marks:'个断点',banks:'个题库',records:'道题'}[k])).join(' · ');
  function saveFirst() { return btn('下载当前备份',backup,'link','down'); }
  function problem(error) {
    const alert=node('p','warning',error.message || '未写入。请重新打开学习数据。');
    alert.setAttribute('role','alert');
    return alert;
  }
  async function commit(button,edit,after,message,box) {
    if (button.disabled) return;
    if (example) {
      const draft=structuredClone(example);
      edit(draft);
      const marks=Object.keys(draft.marks).length;
      const summary='共有 '+marks+' 个断点、'+draft.banks.length+' 个题库、'+draft.records.length+' 道已练题。';
      show('试算结果',
        node('p','info-box',summary+'试算只用了示例数据。'),
        node('h3','','哪些内容保留了下来？'),
        node('p','small','第一讲仍从第 '+draft.marks.s1.position+' 秒继续。同名的「周一练习」保留本机的 1 题。第一道口算仍然只记 1 次作答。'),
        node('p','small','这两份示例没有写入你的学习记录。'),
        group('action-row',btn('换个选法',preview,'button primary'),btn('关闭示例',close)),
        group('action-row',btn('打开我的学习数据',openData,'link')));
      return;
    }
    const panel=button.closest('dialog');
    const controls=Array.from(panel.querySelectorAll('button:not(:disabled),input:not(:disabled)'));
    for (const el of controls) el.disabled=true;
    box.replaceChildren();
    try {
      const saved=await db.change(draft=>{
        if (!panel.open || !button.isConnected) return false;
        return edit(draft);
      });
      if (!saved) return;
    } catch (e) {
      box.replaceChildren(problem(e));
      return;
    } finally {
      for (const el of controls) el.disabled=false;
    }
    if (button.isConnected) close();
    after(before);
    notice(message);
  }
  function confirmReplace() {
    const box=group('');
    const run=btn('确认替换全部',()=>commit(run,plan.replace,onRestore,'已替换学习数据',box),'button danger');
    show('替换全部学习数据',
      node('p','warning','包括上一步没有勾选的项目。本机独有的内容会被移除，当前练习将结束。音视频和字幕需要重新选择。'),
      node('h3','','当前数据'),node('p','small',sizeText(counts.local)),
      node('h3','','替换后'),node('p','small',sizeText(counts.backup)),
      node('p','small','课程选择和播放设置也会使用备份中的值。'),
      group('action-row',saveFirst()),box,
      group('action-row',btn('返回预览',preview),run));
  }
  function preview() {
    const table=node('table','restore-table');
    const head=table.createTHead().insertRow();
    for(const label of ['补入内容','本机','备份','新增']) {
      const th=node('th','',label);
      th.scope='col';
      head.append(th);
    }
    const body=table.createTBody();
    const cells={};
    for(const key of keys) {
      const row=body.insertRow();
      const name=node('th');
      name.scope='row';
      if(key==='marks' && hasMedia) name.append(node('span','sub-mark',names[key]));
      else {
        const category=key==='marks'?'media':key;
        const pick=node('input');
        pick.type='checkbox';
        pick.setAttribute('aria-label',key==='media'?'媒体引用和课程断点':names[key]);
        pick.disabled=category==='media'?!(counts.add.media+counts.add.marks):!counts.add[category];
        pick.checked=choices[category]=!pick.disabled && choices[category];
        pick.onchange=()=>{choices[category]=pick.checked;paint()};
        const label=node('label');
        label.append(pick,names[key]);
        name.append(label);
      }
      cells[key]=node('td');
      row.append(name,node('td','',counts.local[key]),node('td','',counts.backup[key]),cells[key]);
    }
    const feedback=group('');
    const state=node('p','small');
    state.setAttribute('role','status');
    let selection;
    const add=btn(example?'试算补入':'确认补入',()=>commit(add,selection.apply,onMerge,
      '已补入所选记录，原有进度和设置已保留',feedback),'button primary','plus');
    function paint() {
      selection=plan.select(choices);
      for (const key of keys) {
        cells[key].textContent=selection.add[key]?'+'+selection.add[key]:'0';
        cells[key].className=selection.add[key]?'will-add':'';
      }
      add.disabled=Boolean(selection.problem);
      state.textContent=selection.problem?
        selection.problem+'。未写入数据。':(hasMedia?'媒体引用与断点一起选择，新媒体需重新关联原文件。':'')+
        '练习记录按题计数，含对应原题。单独补入也能重练错题。';
      state.className=selection.problem?'warning':'small';
      feedback.replaceChildren();
    }
    paint();
    const conflictsBox=group('restore-notes');
    if(conflicts.length) {
      const list=node('details');
      list.append(node('summary','',conflicts.length+' 个题库同名或同编号，内容不同，补入时将跳过'));
      for(const name of conflicts) list.append(node('p','small',name));
      conflictsBox.append(list);
    }
    if(blockedMedia) conflictsBox.append(node('p','warning',blockedMedia+' 个媒体编号相同但文件信息不同，补入时会连同对应断点一起跳过。'));
    if(temporary) conflictsBox.append(node('p','warning','当前仅临时保存。操作后请在关闭页面前重新下载备份。'));
    const footer=[];
    if(!example) {
      const replace=btn('改用整份备份替换…',confirmReplace,'link replace-link');
      replace.disabled=Boolean(plan.replacementProblem);
      const foot=group('recovery-secondary',saveFirst(),replace);
      if(plan.replacementProblem) foot.append(node('p','small',plan.replacementProblem+'，不能整份替换。'));
      footer.push(foot);
    }
    show(example?'恢复预览 · 示例':'恢复预览',
      node('p','small',example?'用两份虚构记录试算。两边都做过第一道口算，都有「周一练习」。试着只勾选练习记录，看看会多几道题。':
        '只补入勾选的新内容。已有断点、同一道题的作答次数和当前设置都保留本机值。'),
      table,conflictsBox,state,feedback,group('action-row',add,btn(example?'关闭示例':'取消',close)),...footer);
  }
  preview();
}
