import { byId, node, btn, iconButton, ico, group, selectList } from './dom.mjs';
import { newId, notifyUser, exportExercises } from './tools.mjs';
import { newPractice, currentQuestion, saveResponse, respond, advance, practiceSummary, stats, isPending } from '../lib/session.mjs';
import { LETTERS, answerText } from '../lib/questions.mjs';
import { builtInBanks } from './lessons.mjs';

const kindLabel = {single:'单选', multiple:'多选', math:'计算', text:'填空'};

function metrics(entries) {
  return group('metric-grid', ...entries.map(([label,value])=>
    group('metric',node('strong','',value),node('span','',label))));
}

function sectionHead(name,description,...actions) {
  return group('page-heading',group('',node('h1','',name),node('p','muted',description)), ...actions);
}

function solution(q,reply) {
  const wrong = reply?.correct === false;
  const title = reply?.mode === 'manual' ? (wrong?'这道题已加入错题本':'答对了') :
    (q.solved?'计算结果':'参考答案');
  const body = group('solution'+(wrong?' incorrect':''),node('h3','',title),
    node('p','answer',answerText(q)));
  if (reply?.mode === 'manual' && !q.options.length) body.append(node('p','small','你的答案为 ' + reply.pick));
  if (q.steps.length) {
    const list = node('ol','steps');
    for (const step of q.steps) list.append(node('li','',step));
    body.append(list);
  }
  if (q.explanation) body.append(node('p','small',q.explanation));
  body.setAttribute('role','status');
  return body;
}

export function createPractice({db,dialogs,navigate,view,onStats,continueCourse}) {
  let round = null, timer, saving = false, reviewLimit = 24, archive = false;
  const space = byId('page-practice'), book = byId('page-review');
  const ready = ()=>view() === 'practice' && !document.hidden && !byId('popup').open;
  const stop = ()=>{clearInterval(timer); timer = undefined;};
  function suspend() {
    stop();
    if (round) round.automatic = false;
    const control = byId('autoControl');
    if (control) control.textContent = '继续演示';
    if (byId('remaining')) byId('remaining').textContent = '已暂停';
  }
  function reset() {
    stop();
    round = null;
    archive = false;
    reviewLimit = 24;
  }
  function request(questions,name,automatic=false,origin=null) {
    if (saving) return notifyUser('正在记录这次作答，请稍后');
    if (!questions.length) return notifyUser('这里还没有可练习的题目');
    function begin() {
      stop();
      round = {...newPractice(questions,newId()), name, automatic, origin, picks:[], text:''};
      if (automatic) respond(round,'','demo');
      navigate('practice');
    }
    if (round && currentQuestion(round)) {
      suspend();
      dialogs.confirm('开始另一组练习','会结束当前练习，已经批改的记录会保留。','开始新练习',()=>{
        dialogs.close();
        begin();
      });
    } else begin();
  }
  function home() {
    const mine = db.get().banks;
    const score = stats(db.get().records);
    const list = group('bank-grid');
    const blocks = [
      ['示例题库',builtInBanks],
      ['我的题库',mine.slice().reverse()]
    ];
    for (const [title,banks] of blocks) {
      list.append(node('h2','bank-label',title));
      if (!banks.length) {
        list.append(group('panel empty',ico('up'),node('h3','','带上自己的题目'),
          node('p','','选择 CSV、TSV、JSON 或 TXT，也可以直接粘贴算式。'),
          btn('粘贴或导入',dialogs.importBank,'link')));
      }
      for (const bank of banks) {
        const meta = bank.questions.length + ' 题 · ' + (bank.id === 'intro'?'跟随示例课程':bank.id === 'math'?'逐步计算':'自建题库');
        const start = ()=>request(bank.questions,bank.name);
        const open = btn('',start,'bank-open');
        open.append(group('number ' + (bank.id==='intro'?'mint':bank.id==='math'?'peach':'lavender'),ico(bank.id==='math'?'auto':'book')),
          group('',node('h2','',bank.name),node('p','small',meta)));
        const actions = group('bank-actions', btn('自己练',start,'button primary'),
          btn('自动演示',()=>request(bank.questions,bank.name,true),'button outline','auto'),
          btn('批量批改',()=>dialogs.batch(bank),'button outline'));
        if (bank.id.startsWith('b-')) {
          const remove = iconButton('移除题库 ' + bank.name,()=>dialogs.confirm('移除题库',
            '移除「' + bank.name + '」后，做过的题仍保留在学习记录中。','确认移除',async()=>{
              await db.change(s=>{
                s.banks = s.banks.filter(item=>item.id!==bank.id);
                if (s.current.bank===bank.id) s.current.bank='intro';
              });
              onStats();
              home();
            }),'trash');
          actions.append(iconButton('导出题库 ' + bank.name,()=>exportExercises(bank.questions),'down'),remove);
        }
        list.append(group('bank-row',open,actions));
      }
    }
    const side = group('panel',node('h2','','我的练习'),
      metrics([['已练题目',score.distinct],['首次答对',score.firstHits],['作答次数',score.answers],['待复习',score.pending]]),
      node('p','small','只统计你亲自提交的答案。自动演示和跳过都不计入成绩。'),
      group('action-row',btn('打开错题本',()=>navigate('review'),'link')));
    space.replaceChildren(sectionHead('练习','自己作答，或让题目逐步展示解法。',
      btn('导入题库',dialogs.importBank,'button primary','plus')),group('work-grid',list,side));
  }
  function listResults() {
    const s = round;
    const score = practiceSummary(s);
    const mistake = s.responses.filter(a=>a.correct===false).map(a=>a.q);
    const actions = group('action-row');
    if (s.origin) actions.append(btn(s.origin.next?'继续下一讲':'回到课程',()=>finishCourse(s),'button primary','learn'));
    if (mistake.length) actions.append(btn('重练本轮错题',()=>request(mistake,'本轮错题'),'button primary','loop'));
    actions.append(btn('再练一次',()=>request(s.items,s.name)),btn('返回题库',leaveRound,'link'));
    const heading = score.attempted ? '本轮答对 ' + score.correct + ' / ' + score.attempted + ' 题' :
      score.shown === s.items.length?'本轮演示结束':'本轮已结束';
    space.replaceChildren(sectionHead(s.name,'本次共 ' + s.items.length + ' 题'),
      group('panel practice-card',node('h2','',heading),
        metrics([['亲自作答',score.attempted],['答错',mistake.length],['查看演示',score.shown],['跳过',score.skipped]]),
        node('p','small','查看答案和跳过的题不计分。'), actions));
  }
  function finishCourse(s) {
    if (s !== round) return;
    reset();
    continueCourse(s.origin);
  }
  function leaveRound() {
    if (saving) return;
    const leave = ()=>{ reset(); navigate('practice'); };
    if (currentQuestion(round)) {
      dialogs.confirm('结束本轮练习','已批改的作答会保留，未完成的题不计分。','结束本轮',leave);
    } else leave();
  }
  function move(s,index) {
    if (!ready() || saving || s !== round || s.index !== index || !s.responses[index]) return;
    stop();
    const next = advance(s);
    s.text = '';
    s.picks = [];
    if (!next && s.automatic && s.origin?.next) return finishCourse(s);
    if (next && s.automatic) respond(s,'','demo');
    present();
  }
  function countdown(box,s,index) {
    stop();
    if (!s.automatic) return;
    const till = performance.now() + db.get().settings.explain * 1000;
    function tick() {
      if (!ready() || s !== round || s.index!==index || !s.automatic) return stop();
      const left = Math.ceil((till-performance.now())/1000);
      box.textContent = left + ' 秒后继续';
      if (left <= 0) move(s,index);
    }
    timer = setInterval(tick,200);
    tick();
  }
  async function submit(s,index,mode) {
    if (!ready() || saving || s!==round || s.index!==index || s.responses[index]) return;
    const q = currentQuestion(s);
    let response;
    try {
      response = respond(s,q.options.length?s.picks:s.text,mode);
      if (!response) return;
      if (mode==='manual') {
        saving = true;
        await db.change(draft=>saveResponse(draft.records,response));
        onStats();
      }
    } catch(error) {
      if (response) s.responses.pop();
      notifyUser(error.message);
      return;
    } finally { saving = false; }
    if (s===round && view()==='practice') present(true);
  }
  function progressPanel(s) {
    const brief = practiceSummary(s);
    const grid = group('numbers');
    const from = Math.floor(s.index/30)*30;
    for (let i=from; i<Math.min(from+30,s.items.length); i++) {
      const a = s.responses[i];
      const state = !a?'':a.mode==='manual'?(a.correct?'correct':'wrong'):a.mode;
      const square = node('span','square '+state+(s.index===i?' current':''),i+1);
      square.title = '第 ' + (i+1) + ' 题 · ' + ({correct:'答对',wrong:'答错',demo:'已展示',skip:'已跳过'}[state]||'待答');
      grid.append(square);
    }
    const panel = group('panel',node('h2','','本轮进度'),grid,
      node('p','small','答对 ' + brief.correct + ' · 答错 ' + (brief.attempted-brief.correct) +
      ' · 演示 ' + brief.shown + ' · 跳过 ' + brief.skipped));
    if (s.responses[s.index]?.mode==='demo') {
      const delay = node('select');
      delay.id = 'demoDelay';
      selectList(delay,[3,6,10].map(seconds=>[seconds,seconds+' 秒']),db.get().settings.explain);
      delay.onchange = async()=>{
        const value = Number(delay.value);
        stop();
        try { await db.change(draft=>{ draft.settings.explain=value; }); }
        catch(error) { notifyUser(error.message); }
        if (s===round && ready()) present();
      };
      const label = node('label','','每题停留');
      label.htmlFor = delay.id;
      panel.append(group('control',label,delay),node('p','muted','演示只展示答案，不改变成绩。'));
    }
    return panel;
  }
  function present(afterAnswer=false) {
    stop();
    const s = round;
    if (!s) return home();
    const index = s.index, q = currentQuestion(s);
    if (!q) return listResults();
    const reply = s.responses[index];
    const title = node('h2','',q.question);
    title.id = 'prompt';
    title.tabIndex = -1;
    const badge = group('badge-row',node('span','chip',kindLabel[q.kind]),
      node('span','small','第 '+(index+1)+' / '+s.items.length+' 题'));
    if (q.lesson) badge.append(node('span','small',q.lesson));
    if (reply?.mode==='demo') badge.append(node('span','chip orange','演示 · 不计分'));
    const demo = reply?.mode==='demo';
    const card = group('panel practice-card'+(demo?' demonstrating':''),badge,title);
    const inputs = group('answers'), actions = group('action-row');
    const choose = btn('提交答案',()=>submit(s,index,'manual'),'button primary','check');
    choose.disabled = true;
    if (q.options.length) {
      if (demo && q.options.every(value=>Array.from(value).length<=12)) inputs.classList.add('short-options');
      const toggle = ()=>{
        [...inputs.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(s.picks.includes(LETTERS[i]))));
        choose.disabled = !s.picks.length;
      };
      q.options.forEach((value,i)=>{
        const k = LETTERS[i];
        const input = btn('',()=>{
          if (s!==round || s.index!==index || s.responses[index] || saving) return;
          if (q.kind==='multiple') s.picks = s.picks.includes(k)?s.picks.filter(n=>n!==k):[...s.picks,k];
          else s.picks = [k];
          toggle();
        },'choice');
        input.append(node('span','letter',k),node('span','',value));
        if (reply) {
          input.disabled = true;
          const correct = q.answer.includes(k);
          if (correct || reply.pick.includes(k)) {
            input.classList.add(correct?'yes':'no');
            input.append(ico(correct?'check':'close'));
          }
        }
        inputs.append(input);
      });
      toggle();
      card.append(inputs);
    } else if (!reply) {
      const entry = node('input');
      entry.type = 'text';
      entry.placeholder = q.kind==='math'?'填写结果，例如 0.5 或 1/2':'填写答案';
      entry.setAttribute('aria-label','你的答案');
      entry.autocomplete = 'off';
      entry.maxLength = 260;
      entry.value = s.text;
      choose.disabled = !s.text.trim();
      entry.oninput = ()=>{s.text=entry.value;choose.disabled=!s.text.trim();};
      entry.onkeydown = event=>{
        if (event.key==='Enter' && !event.isComposing && !event.repeat && !choose.disabled) choose.click();
      };
      inputs.append(entry);
      card.append(inputs);
    }
    if (!reply) {
      actions.append(choose,btn('看解法',()=>submit(s,index,'demo'),'button outline','auto'),
        btn('跳过',()=>{respond(s,'','skip');move(s,index);},'link'));
    } else {
      if (reply.mode!=='skip') card.append(solution(q,reply));
      const last = index + 1 === s.items.length;
      const next = btn(last?(s.automatic&&s.origin?.next?'继续下一讲':'看本轮结果'):'下一题',()=>move(s,index),'button primary','arrow');
      actions.append(next);
      if (reply.mode==='demo') {
        const pause = btn(s.automatic?'暂停演示':'继续演示',()=>{
          s.automatic = !s.automatic;
          present();
        });
        pause.id = 'autoControl';
        const left = node('span','small');
        left.id = 'remaining';
        actions.append(pause,left);
        countdown(left,s,index);
      }
    }
    card.append(actions);
    const head = sectionHead(s.name,s.origin?'随堂练习 · ' + s.origin.name:demo?'逐题演示，可以随时暂停':'练完一组即可查看本轮结果',
      btn('结束本轮',leaveRound,'button outline compact','close'));
    space.replaceChildren(head,group('work-grid',card,progressPanel(s)));
    if (afterAnswer && reply) {
      const content = card.querySelector('.solution');
      if (content && content.getBoundingClientRect().bottom>window.innerHeight) {
        content.scrollIntoView({block:'nearest',behavior:'instant'});
      }
    }
    if (!afterAnswer && !s.automatic) title.focus({preventScroll:true});
    if (!afterAnswer) window.scrollTo({top:0});
  }
  function review() {
    const all = db.get().records.filter(r=>r.hits<r.tries).sort((a,b)=>b.lastAt-a.lastAt);
    const pending = all.filter(isPending), learned = all.filter(r=>!isPending(r));
    const list = archive?learned:pending;
    const filters = group('segment filter');
    for (const [label,value] of [['待复习 '+pending.length,false],['已掌握 '+learned.length,true]]) {
      const tab = btn(label,()=>{archive=value;reviewLimit=24;review();},'');
      tab.setAttribute('aria-pressed',String(value===archive));
      filters.append(tab);
    }
    const batch = list.slice(0,60).map(r=>r.q);
    const start = btn(list.length>60?'练前 60 题':'开始重练',()=>request(batch,'错题重练'),'button primary','loop');
    start.disabled = !batch.length;
    const tools = group('between review-actions',filters);
    if (list.length) {
      for (let from=0;from<list.length;from+=600) {
        const label = list.length<=600?'导出本组题目':'导出第 '+(from+1)+'–'+Math.min(from+600,list.length)+' 题';
        tools.append(btn(label,()=>exportExercises(list.slice(from,from+600).map(r=>r.q)),'link'));
      }
    }
    const rows = group('review-list');
    if (!list.length) rows.append(group('panel empty',ico('book'),
      node('h2','',archive?'还没有已掌握的错题':'暂时没有待复习的题目'),
      node('p','','做错的题会自动出现在这里。连续两次答对，就会转到已掌握。'),
      btn('去练习',()=>navigate('practice'),'button primary compact')));
    for (const r of list.slice(0,reviewLimit)) {
      const q = r.q;
      const detail = node('details');
      detail.append(node('summary','','查看答案和解析'),solution(q));
      const badges = group('badge-row',node('span','chip',kindLabel[q.kind]),node('span','small',
        '答错 '+(r.tries-r.hits)+' 次 · 连续答对 '+r.streak+' 次' + (q.lesson?' · '+q.lesson:'')));
      const card = group('panel review-row',
        group('between',group('',badges,node('h2','',q.question)),
          btn('重练这题',()=>request([q],'错题重练'),'button outline compact','loop')),
        node('p','wrong-copy','上次错答为 ' + r.lastWrong),detail);
      rows.append(card);
    }
    if (reviewLimit < list.length) rows.append(btn('再显示 24 道',()=>{
      reviewLimit += 24;
      review();
    }));
    book.replaceChildren(sectionHead('错题本','同一道题连续答对两次，自动移到已掌握。',start),tools,rows);
  }
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden && round?.automatic) {
      suspend();
      if (byId('remaining')) byId('remaining').textContent = '已暂停';
    }
  });
  return { request, reset, suspend, busy:()=>saving,
    render:section=>{ if (section==='practice') present(); if (section==='review') review(); } };
}
