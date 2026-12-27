import { byId, node, btn, ico, group, iconButton, selectList, timeLabel } from './dom.mjs';
import { notifyUser, createDialogs } from './tools.mjs';
import { createStore, STORAGE_KEY } from '../lib/store.mjs';
import { mediaEntry, orderMedia, mergeMedia, recordPosition, afterLesson, PLAY_RATES, MAX_MEDIA, gate } from '../lib/queue.mjs';
import { linkedQuestions, stats } from '../lib/session.mjs';
import { builtInBanks, lessons } from './lessons.mjs';
import { createPlayer } from './player.mjs';
import { createPractice } from './practice.mjs';
import { createListening } from './listening.mjs';
import { SUBTITLE_TYPE } from '../lib/transcripts.mjs';

function openStorage() {
  try {
    const backend = window.localStorage;
    const key = STORAGE_KEY+'.probe';
    backend.setItem(key,'1');
    backend.removeItem(key);
    const lock = navigator.locks ? job=>navigator.locks.request(STORAGE_KEY,job) : undefined;
    return {db:createStore(backend,lock), temporary:false};
  } catch {
    let raw = null;
    byId('storageWarning').hidden = false;
    byId('storageWarning').textContent = '本机存储不可用或原记录无法读取。原记录未被覆盖。本次仅暂存，关闭页面前请下载备份。';
    byId('saveBadge').textContent = '本次仅临时保存';
    return {db:createStore({getItem:()=>raw, setItem:(_,v)=>{raw=v;}}), temporary:true};
  }
}

function startApp() {
  for (const el of document.querySelectorAll('i[data-icon]')) el.replaceWith(ico(el.dataset.icon));
  // @standalone-start
  if (location.protocol==='https:' && location.hostname==='cjy-cwj.github.io') {
    const tools = group('inline site-tools');
    for (const [label,file] of [['下载离线版','StudyLoop.html'],['下载 Skill','studyloop-skill.zip']]) {
      const link = node('a','link',label);
      link.href = './'+file;
      link.download = file;
      tools.append(link);
    }
    byId('saveBadge').after(tools);
  }
  // @standalone-end
  const {db,temporary} = openStorage();
  const labels = [['learn','课程','learn'],['practice','练习','test'],['review','错题本','book']];
  const tabs = new Map(), sources = new Map(), imports = gate();
  let page = 'learn', shelf = db.get().current.shelf, id = db.get().current[shelf];
  let importing = false;
  const local = ()=>shelf==='local';
  const tracks = ()=>local()?db.get().media:lessons;
  const banks = ()=>[...builtInBanks,...db.get().banks];
  const linked = ()=>local()?banks().find(b=>b.id===db.get().current.bank) || builtInBanks[0]:builtInBanks[0];
  function context() {
    const all = tracks();
    const index = all.findIndex(t=>t.id===id);
    const track = all[index];
    const next = index<0?null:all[index+1];
    const questions = track ? linkedQuestions(linked().questions,track.name,!next):[];
    return {index,track,next,questions};
  }
  function warn(error) {
    const warn = byId('storageWarning');
    warn.hidden = false;
    warn.textContent = error.message || '本次修改未能保存，请重试';
  }
  async function change(edit,after) {
    try {
      if (await db.change(edit)) after?.();
      return true;
    } catch(error) { warn(error); return false; }
  }
  const chooseFiles = ()=>byId('mediaPicker').click();
  const listening = createListening(()=>player,questions=>{
    const {track}=context();
    if (track) practice.request(questions,'原句填空',false,{id,shelf,name:track.name,next:null});
  });
  const player = createPlayer({
    onTime:listening.time, onRepeat:listening.repeat,
    progress:(ref,pos,duration,end)=>change(s=>recordPosition(s,ref,pos,duration,end),()=>updateMarks(ref)),
    ended:lessonEnded,
    chooseFiles,
    onPlay:()=>{ if (page!=='learn' || byId('popup').open) player.pause(); }
  });
  function pause() { player.pause(); practice.suspend(); }
  const dialogs = createDialogs({db,temporary,pause,
    onBatch:()=>{
      onStats();
      if (page==='practice' || page==='review') practice.render(page);
    },
    onImport:bank=>{
      onStats();
      navigate('practice');
      notifyUser('已导入「' + bank.name + '」，共 ' + bank.questions.length + ' 题');
    },
    onMerge:before=>{
      if (!before.marks[id] && db.get().marks[id]) openLesson();
      else renderQueue();
      onStats();
      if (page==='practice' || page==='review') practice.render(page);
    },
    onRestore:()=>{
      imports.revoke();
      sources.clear();
      listening.clear();
      player.release();
      practice.reset();
      shelf = db.get().current.shelf;
      id = db.get().current[shelf];
      byId('storageWarning').hidden = !temporary;
      openLesson();
      onStats();
      navigate('learn');
    }
  });
  const practice = createPractice({db,dialogs,navigate,view:()=>page,onStats,continueCourse});
  for (const [key,title,icon] of labels) {
    const tab = btn(title,()=>navigate(key),'nav-item',icon);
    tabs.set(key,tab);
    byId('nav').append(tab);
  }
  const count = node('span','counter');
  tabs.get('review').append(count);
  function onStats() {
    const pending = stats(db.get().records).pending;
    count.hidden = !pending;
    count.textContent = pending;
    updateRules();
  }
  function navigate(target) {
    if (!tabs.has(target) || practice.busy()) return;
    if (target!=='learn') player.pause();
    if (target!=='practice') practice.suspend();
    for (const [key,tab] of tabs) {
      byId('page-'+key).hidden = key!==target;
      if (key===target) tab.setAttribute('aria-current','page');
      else tab.removeAttribute('aria-current');
    }
    page = target;
    if (target==='learn') {
      renderQueue();
      updateRules();
    } else practice.render(target);
    if (location.hash!=='#'+target) {
      try { history.replaceState(null,'','#'+target); } catch { /* Some file: viewers restrict history changes. */ }
    }
    window.scrollTo({top:0});
  }
  function route() {
    const key = location.hash.slice(1);
    if (key==='recover') {
      navigate('learn');
      if (page==='learn') dialogs.tryRecovery();
      return;
    }
    if (key==='math') return practice.request(builtInBanks[1].questions,builtInBanks[1].name,true);
    if (key==='listen') {
      navigate('learn');
      if (page==='learn') listening.show();
      return;
    }
    navigate(tabs.has(key)?key:'learn');
  }
  byId('brand').onclick = event=>{ event.preventDefault(); navigate('learn'); };
  window.addEventListener('hashchange',route);

  function describe(track) {
    const mark = db.get().marks[track.id];
    const time = mark?.duration || track.time;
    const parts = [];
    if (mark?.complete) parts.push('已播完');
    else if (mark?.position) parts.push('上次 '+timeLabel(mark.position));
    if (time) parts.push(timeLabel(time));
    if (local() && !sources.has(track.id)) parts.push('待关联');
    if (local() && !parts.length) parts.push((track.size/1048576).toFixed(1)+' MB');
    if (local() && tracks().some(other=>other.id!==track.id && other.name===track.name)) {
      parts.push('编号 '+track.id.slice(2,8));
    }
    return parts.join(' · ');
  }
  const references = new Map();
  function updateMarks(ref) {
    const track = tracks().find(row=>row.id===ref);
    if (!track) return;
    const line = references.get(ref);
    if (line) { line.textContent=describe(track); line.classList.toggle('done',Boolean(db.get().marks[ref]?.complete)); }
    updateTotal();
  }
  function updateTotal() {
    const all = tracks(), done = all.filter(item=>db.get().marks[item.id]?.complete).length;
    byId('queueCount').textContent = '已播完 '+done+' / '+all.length;
    byId('learnSub').textContent = local() ? '本地课程 · '+all.length+' 讲 · 已关联 '+all.filter(t=>sources.has(t.id)).length+' 讲' :
      '文件管理入门 · 3 讲 · 1 分 12 秒';
  }
  function renderQueue() {
    const rows = byId('lessonRows');
    rows.replaceChildren();
    references.clear();
    for (const item of byId('shelves').querySelectorAll('button')) {
      item.setAttribute('aria-pressed',String(item.dataset.shelf===shelf));
    }
    const all = tracks();
    if (!all.length) rows.append(btn('选择本地音视频',chooseFiles,'drop-block','up'));
    all.forEach((track,index)=>{
      const active = track.id===id;
      const play = btn('',()=>select(shelf,track.id,player.isRunning()),'lesson-link');
      play.title = track.name;
      if (active) play.setAttribute('aria-current','true');
      const small = node('span','small'+(db.get().marks[track.id]?.complete?' done':''),describe(track));
      references.set(track.id,small);
      const meta = node('span','meta');
      meta.append(node('strong','',track.name),small);
      play.append(node('span','number '+(track.accent || ['mint','peach','lavender'][index%3]),String(index+1).padStart(2,'0')),meta);
      const line = group('lesson-line'+(active?' active':''),play);
      if (local()) {
        const remove = iconButton('移除 ' + track.name,()=>removeTrack(track),'close');
        remove.classList.add('remove');
        line.append(remove);
      }
      rows.append(line);
    });
    const active = rows.querySelector('.active');
    if (active && rows.scrollHeight>rows.clientHeight) {
      rows.scrollTop += active.getBoundingClientRect().top - rows.getBoundingClientRect().top - rows.clientHeight/3;
    }
    updateTotal();
  }

  function updateRules() {
    const {index,track,next,questions} = context();
    const conf = db.get().settings;
    byId('trackLabel').textContent = track?'第 ' + (index + 1) + ' 讲 · 共 ' + tracks().length + ' 讲':'本地课程';
    byId('currentTitle').textContent = track?.name || '等待导入';
    byId('lessonQuiz').disabled = !track;
    byId('prevLesson').disabled = index<=0;
    byId('nextLesson').disabled = !next;
    byId('rate').value = String(conf.rate);
    byId('follow').value = conf.follow;
    byId('linkedBankRow').hidden = !local();
    if (local()) selectList(byId('linkedBank'),banks().map(b=>[b.id,b.name]),linked().id);
    const hint = {
      queue:'播放完自动衔接下一讲。你也可以随时暂停，回来接着看。',
      practice:'播完先自己答题，完成后选择是否继续下一讲。',
      demo:'播完逐题展示答案和解析，再自动续播。演示不计分。',
      stop:'这一讲播完后停下，等你手动继续。'
    }[conf.follow];
    const associated = !track?'':questions.length?' 本讲有 '+questions.length+' 道随堂题。':
      ' 本讲暂无关联题。请在题库的「课程」列填写文件名。';
    byId('followHint').textContent = hint+associated;
    byId('lessonQuiz').title = questions.length?'练习本讲的 '+questions.length+' 道题':'打开题库';
  }
  function openLesson(auto=false) {
    const {track} = context();
    listening.attach(track);
    player.open(track,sources.get(id),db.get().marks[id],db.get().settings.rate,auto);
    renderQueue();
    updateRules();
  }
  function select(groupKey,key,auto=false) {
    if (page!=='learn') return;
    if (key===id && groupKey===shelf) {
      if (auto) player.start();
      return;
    }
    player.pause();
    shelf = groupKey;
    id = key;
    openLesson(auto);
    change(s=>{
      if (groupKey==='local' && key && !s.media.some(row=>row.id===key)) return false;
      s.current.shelf=groupKey;
      s.current[groupKey]=key;
    });
  }
  function removeTrack(track) {
    dialogs.confirm('从队列移除','移除「'+track.name+'」和这段课程的播放进度。电脑上的原文件会保留。','确认移除',async()=>{
      await db.change(s=>{
        const at = s.media.findIndex(t=>t.id===track.id);
        if (at<0) return false;
        s.media.splice(at,1);
        delete s.marks[track.id];
        if (s.current.local===track.id) s.current.local=s.media[at]?.id || s.media[at-1]?.id || '';
      });
      sources.delete(track.id);
      listening.remove(track.id);
      if (id===track.id) { id=db.get().current.local; openLesson(); }
      else {renderQueue();updateRules();}
    });
  }
  function lessonQuiz(automatic=false,after=false) {
    const {track,next,questions} = context();
    if (!track) return;
    player.pause();
    if (!questions.length) {
      navigate('practice');
      return notifyUser('本讲尚未关联题目。导入时在「课程」列填写本讲文件名。');
    }
    practice.request(questions,track.name,automatic,{id, name:track.name, shelf, next:after?next?.id:null});
  }
  function lessonEnded(ref) {
    if (ref!==id || page!=='learn' || byId('popup').open) return;
    const {next,questions} = context();
    const action = afterLesson(db.get().settings.follow,questions.length,next);
    if (action==='next') return select(shelf,next.id,true);
    if (action==='practice' || action==='demo') return lessonQuiz(action==='demo',true);
    notifyUser(action==='finish'?'已经播到队列末尾':'本讲已播完');
  }
  function continueCourse(origin) {
    navigate('learn');
    if (shelf!==origin.shelf || id!==origin.id) return notifyUser('队列已切换，可手动选择下一讲');
    if (origin.next && context().next?.id===origin.next) select(shelf,origin.next,true);
  }
  async function importMedia(files) {
    if (importing || !files.length) return;
    const fileList=files.filter(file=>!SUBTITLE_TYPE.test(file.name));
    const subtitles=files.filter(file=>SUBTITLE_TYPE.test(file.name));
    if (subtitles.length>MAX_MEDIA || fileList.length>MAX_MEDIA) return notifyUser('一次最多选 200 个音视频文件和 200 份字幕');
    if (!fileList.length && subtitles.length===1) return listening.load(subtitles[0]);
    if (!fileList.length && (!local() || !tracks().length)) return notifyUser('请先在「本地课程」选择一讲，或者同时选择音视频和同名字幕。');
    const active = imports.issue();
    const fresh = new Map(), entries = [];
    importing = true;
    byId('addMedia').disabled = true;
    player.pause();
    try {
      if (!fileList.length) {
        const summary=await listening.pair(tracks(),subtitles);
        if (active() && summary) notifyUser(summary);
        return;
      }
      for (const file of orderMedia(fileList)) {
        const entry = await mediaEntry(file);
        if (!active()) return;
        fresh.set(entry.id,file);
        entries.push(entry);
      }
      await db.change(s=>{
        if (!active()) return false;
        s.media = mergeMedia(s.media,entries);
        if (!fresh.has(s.current.local)) s.current.local = entries[0].id;
        s.current.shelf='local';
      });
      if (!active()) return;
      for (const [key,file] of fresh) sources.set(key,file);
      listening.resetReport();
      if (page==='learn') {
        player.pause();
        shelf = 'local';
        id = db.get().current.local;
        openLesson();
      }
      const prefix='已关联 '+fresh.size+' 个音视频';
      if (!subtitles.length) return notifyUser(prefix+'，重复项已合并');
      const summary=await listening.pair(db.get().media,subtitles);
      if (active()) notifyUser(prefix+'。'+(summary || '已切换选择，请重新选择字幕。'));
    } catch(error) { notifyUser(error.message); }
    finally { importing=false;byId('addMedia').disabled=false; }
  }
  byId('addMedia').onclick = chooseFiles;
  byId('mediaPicker').onchange = event=>{
    const files = Array.from(event.target.files);
    event.target.value='';
    importMedia(files);
  };
  for (const name of ['drop','dragover']) document.addEventListener(name,event=>{
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    if (name==='drop' && page==='learn' && !byId('popup').open) {
      importMedia(Array.from(event.dataTransfer.files));
    }
  });
  for (const item of byId('shelves').querySelectorAll('button')) {
    item.onclick = ()=>{
      const target = item.dataset.shelf;
      select(target,db.get().current[target] || (target==='local'?db.get().media[0]?.id || '':'s1'));
    };
  }
  function jump(by) {
    const row = tracks()[context().index+by];
    if (row) select(shelf,row.id,player.isRunning());
  }
  byId('prevLesson').onclick = ()=>jump(-1);
  byId('nextLesson').onclick = ()=>jump(1);
  byId('lessonQuiz').onclick = ()=>lessonQuiz();
  selectList(byId('rate'),PLAY_RATES.map(n=>[n,n+'×']),db.get().settings.rate);
  for (const control of ['rate','follow','linkedBank']) {
    byId(control).onchange = async event=>{
      const selected = event.target.value;
      await change(s=>{
        if (control==='rate') s.settings.rate=Number(selected);
        else if (control==='follow') s.settings.follow=selected;
        else if (['intro','math'].includes(selected) || s.banks.some(b=>b.id===selected)) s.current.bank=selected;
      });
      updateRules();
      player.speed(db.get().settings.rate);
    };
  }
  window.addEventListener('storage',event=>{
    if (temporary || (event.key!==null && event.key!==STORAGE_KEY)) return;
    try {
      if (!db.refresh()) return;
      if (local() && id && !tracks().some(t=>t.id===id)) {
        player.release(); id=db.get().current.local; openLesson();
      }
      renderQueue();
      onStats();
      player.speed(db.get().settings.rate);
      if (page==='review' || (page==='practice' && practice.atHome())) practice.render(page);
    } catch(error) { warn(error); }
  });
  window.addEventListener('pagehide',()=>player.flush());
  openLesson();
  onStats();
  route();
}
startApp();
