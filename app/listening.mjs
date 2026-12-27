import { byId, node, group, btn, downloadFile } from './dom.mjs';
import { gate } from '../lib/queue.mjs';
import { cueLabel, cueIndex, cueReport } from '../lib/captions.mjs';
import { readTranscript, occupiedTranscripts, stageTranscripts } from '../lib/transcripts.mjs';
import { captionQuestions } from '../lib/cloze.mjs';
import { lessonTerms } from './lessons.mjs';
import { exportExercises } from './tools.mjs';

export function createListening(player,practice) {
  const panel=byId('listening'), picker=byId('cueFile'), search=byId('cueFind');
  const list=byId('cueList'), warning=byId('cueWarning'), source=byId('cueInfo');
  const pageSize=10, attached=new Map(), reads=gate(), rows=new Map();
  const words=byId('cueWords'), quiz=byId('cueExercise'), problem=byId('cueProblem');
  let lesson, cues=[], index=cueIndex([]), hits=[], page=0, playing=-1;
  let position=0, duration=0, loaded=false, selected=-1, repeatAt=-1;

  function status(text='') {
    warning.hidden=!text;
    warning.textContent=text;
  }
  function mark() {
    byId('cueCurrent').disabled=playing<0;
    for (const [i,row] of rows) {
      if (i===playing) row.setAttribute('aria-current','time');
      else row.removeAttribute('aria-current');
      row.classList.toggle('heard',i===repeatAt);
    }
  }
  function repeat(clip,reason,count) {
    const bar=byId('repeatBar');
    bar.hidden=!clip;
    if (clip) {
      repeatAt=selected;
      byId('repeatStep').textContent='正在复听 · 第 '+clip.pass+' / '+clip.count+' 遍';
      byId('repeatText').textContent=cues[repeatAt]?.text || '';
    } else {
      repeatAt=-1;
      if (reason==='done') byId('cueHelp').textContent='已听完 '+count+' 遍，回到复听前的位置。点播放可继续听课。';
      if (reason==='stop') byId('cueHelp').textContent='已退出复听，回到原来的位置。';
    }
    mark();
  }
  function time(seconds,total,ready) {
    const changed=duration!==total || loaded!==ready;
    position=seconds;duration=total;loaded=ready;
    const i=loaded?index.active(Math.round(position*1000)):-1;
    if (!changed && playing===i) return;
    playing=i;
    if (changed && cues.length) paint();
    else mark();
  }
  function act(i,listen) {
    status();
    selected=i;
    try {
      const count=listen?Number(byId('cueTimes').value):0;
      player().cueAt(cues[i],count);
      byId('cueHelp').textContent=listen?'复听结束后会暂停，并回到原来的位置。':'已定位到 '+cueLabel(cues[i].startMs)+'，点播放可从这里继续。';
    } catch(error) { status(error.message); }
  }
  function paint() {
    list.replaceChildren();
    rows.clear();
    const n=hits.length, pages=Math.max(1,Math.ceil(n/pageSize));
    page=Math.min(pages-1,Math.max(0,page));
    byId('cuePages').hidden=pages===1;
    byId('cuePrev').disabled=page===0;
    byId('cueNext').disabled=page+1===pages;
    byId('cuePage').textContent=(page+1)+' / '+pages;
    byId('cueCount').textContent=search.value.trim()?'匹配 '+n+' / '+cues.length+' 句':'共 '+n+' 句';
    byId('cueSave').disabled=!n;
    if (!n) list.append(node('p','small cue-empty','这讲没有匹配的字幕，换个关键词试试。'));
    for (const i of hits.slice(page*pageSize,(page+1)*pageSize)) {
      const cue=cues[i], label=cueLabel(cue.startMs);
      const go=btn('',()=>act(i,false),'cue-jump');
      const clock=node('span','cue-clock',label.endsWith('.000')?label.slice(0,-4):label);
      const text=node('span','cue-text',cue.text);
      go.append(clock,text);
      go.title='定位到 '+label;
      const hear=btn('复听',()=>act(i,true),'button soft compact','loop');
      hear.setAttribute('aria-label','复听第 '+(i+1)+' 句');
      const outside=loaded && cue.startMs>=duration*1000;
      go.disabled=hear.disabled=!loaded || outside;
      if (outside) {
        hear.textContent='超出时长';
        go.title='这句超出了课程时长';
      }
      const row=group('cue-row',go,hear);
      list.append(row);
      rows.set(i,row);
    }
    mark();
  }
  function filter() {
    hits=index.find(search.value);
    page=0;
    paint();
  }
  function refresh() {
    const item=attached.get(lesson?.id);
    const built=lesson?.frames;
    const each=built?lesson.time*1000/built.length:0;
    cues=built?built.map((f,i)=>({startMs:i*each,endMs:(i+1)*each,text:f[1]})):item?.cues || [];
    index=cueIndex(cues);
    playing=loaded?index.active(Math.round(position*1000)):-1;
    search.value='';
    status();
    selected=repeatAt=-1;
    quiz.hidden=true;
    byId('cueMake').setAttribute('aria-expanded','false');
    words.value=(lessonTerms[lesson?.id] || []).join('\n');
    problem.hidden=true;
    problem.textContent='';
    byId('cueAttach').hidden=!!built;
    byId('cuePick').disabled=!lesson;
    byId('cuePick').lastChild.textContent=item?'换字幕':'选字幕';
    byId('cueRemove').hidden=!item;
    source.textContent=!lesson?'先导入音视频并选中一讲。':item?
      item.name+' · 仅本页暂存，关闭后需重新选择。':'为本讲选择或拖入一个 UTF-8 的 SRT 或 VTT 文件，最多 1 MiB。字幕仅本页暂存。';
    byId('cueOverview').textContent=built?'无声示例 · '+cues.length+' 句':cues.length?cues.length+' 句 · 搜索与摘录':'导入 SRT / VTT';
    byId('cueReader').hidden=!cues.length;
    byId('cueHelp').textContent=built?'示例课只有画面。点时间可跳转，点「复听」可回放这一段。换成本地音视频即可听原声。':'点时间或文字可跳转并暂停。点「复听」后听完回到原处，保留学习断点。';
    filter();
  }
  function attach(track) {
    reads.revoke();
    lesson=track;
    loaded=false;
    position=duration=0;
    refresh();
  }
  function show() {
    panel.open=true;
    panel.scrollIntoView({block:'nearest'});
  }
  async function load(file) {
    show();
    if (!lesson || lesson.frames) return status('请在「本地课程」选择要配字幕的音视频。');
    const current=reads.issue();
    const target=lesson.id;
    status();
    player().pause();
    try {
      const next=await readTranscript(file,occupiedTranscripts(attached,target));
      if (!current()) return;
      player().endClip();
      attached.set(target,next);
      resetReport();
      refresh();
      if (loaded && next.cues.some(c=>c.startMs>=duration*1000)) status('部分字幕超出本讲时长。请核对文件，仍可搜索和导出。');
    } catch(error) {
      if (current()) status(error.message+(attached.has(target)?' 仍使用原字幕。':''));
    }
  }
  function resetReport() {
    byId('pairReport').hidden=true;
    byId('pairSkipped').replaceChildren();
    byId('pairSummary').textContent='';
  }
  async function pair(tracks,files) {
    resetReport();
    const current=reads.issue();
    const result=await stageTranscripts(tracks,files,attached,current);
    if (!current() || !result) return null;
    const {added,skipped}=result;
    for (const [id,item] of added) attached.set(id,item);
    if (added.has(lesson?.id)) refresh();
    const summary='已匹配 '+added.size+' 份字幕'+(skipped.length?'，跳过 '+skipped.length+' 份':'');
    if (skipped.length) {
      byId('pairSummary').textContent=summary+' · 查看原因';
      const list=byId('pairSkipped');
      for (const {name,reason} of skipped) list.append(node('li','',name+' · '+reason));
      byId('pairReport').open=false;
      byId('pairReport').hidden=false;
    }
    return summary;
  }
  function remove(id) {
    reads.revoke();
    resetReport();
    attached.delete(id);
    if (lesson?.id!==id) return;
    player().endClip();
    refresh();
  }
  byId('cuePick').onclick=()=>picker.click();
  picker.onchange=()=>{
    const file=picker.files[0];
    picker.value='';
    if (file) load(file);
  };
  byId('cueRemove').onclick=()=>remove(lesson?.id);
  byId('repeatStop').onclick=()=>player().endClip();
  byId('cuePrev').onclick=()=>{page--;paint();};
  byId('cueNext').onclick=()=>{page++;paint();};
  byId('cueCurrent').onclick=()=>{
    if (playing<0) return;
    search.value='';
    hits=index.find();
    page=Math.floor(playing/pageSize);
    paint();
    rows.get(playing)?.querySelector('button')?.focus();
  };
  byId('cueSave').onclick=()=>{
    const md=cueReport(cues,search.value,'md');
    downloadFile('studyloop-excerpt.md',md+'\n','text/markdown;charset=utf-8');
  };
  byId('cueMake').onclick=()=>{
    quiz.hidden=!quiz.hidden;
    byId('cueMake').setAttribute('aria-expanded',String(!quiz.hidden));
    if (!quiz.hidden) {
      player().pause();
      words.focus();
    }
  };
  function makeQuiz(download) {
    problem.hidden=true;
    try {
      const terms=words.value.split('\n').map(s=>s.trim()).filter(Boolean);
      const questions=captionQuestions(cues,terms);
      if (download) exportExercises(questions);
      else {
        player().endClip();
        player().pause();
        practice(questions);
      }
    } catch(error) {
      problem.hidden=false;
      problem.textContent=error.message;
    }
  }
  words.oninput=()=>{problem.hidden=true;};
  byId('cuePractice').onclick=()=>makeQuiz(false);
  byId('cueBank').onclick=()=>makeQuiz(true);
  search.oninput=filter;
  return {attach,time,repeat,show,load,remove,pair,resetReport,clear:()=>{reads.revoke();attached.clear();resetReport();}};
}
