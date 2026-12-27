import { byId, node, btn, group, fieldFor, downloadFile, shortDate, selectList } from './dom.mjs';
import { templateCSV } from './lessons.mjs';
import { parseBank, BANK_LIMIT } from '../lib/questions.mjs';
import { exerciseParts, partFile } from '../lib/parts.mjs';
import { storedZip } from '../lib/zip.mjs';
import { blankState, addBank } from '../lib/store.mjs';
import { readBackupFile } from '../lib/recovery.mjs';
import { previewRecovery, sampleRecovery } from './recovery-view.mjs';
import { parseResponses, evaluateBank, reviewQuestions, renderReport } from '../lib/report.mjs';
import { recordBatch } from '../lib/session.mjs';

export function notifyUser(message) {
  const box = byId('toast');
  clearTimeout(notifyUser.timer);
  box.hidden = false;
  box.textContent = message;
  notifyUser.timer = setTimeout(()=>{ box.hidden = true; },4300);
}

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
}

function showProblem(box,error) {
  box.hidden = false;
  box.textContent = error.message || String(error);
  box.className = 'warning';
  box.setAttribute('role','alert');
}
function promptBox() {
  const box = node('p','info-box');
  box.hidden = true;
  return box;
}

function saveJSON(name,value) {
  downloadFile(name + '.json',JSON.stringify(value),'application/json;charset=utf-8');
}

export function exportExercises(questions,showParts) {
  const parts = exerciseParts(questions);
  const base = 'studyloop-exercises-'+shortDate();
  if (!parts.length) return notifyUser('没有可导出的题目');
  if (parts.length===1) return downloadFile(base+'.json',parts[0].json,'application/json;charset=utf-8');
  const archive = ()=>downloadFile(base+'.zip',
    storedZip(new Map(parts.map((p,i)=>['studyloop/'+partFile(i,parts.length),p.json]))),'application/zip');
  if (!showParts) return archive();
  const reasons = new Set(parts.map(p=>p.reason));
  const why = [];
  if (reasons.has('duplicate')) why.push('同一课程中题干和选项相同的题已分开，保留了各自的答案。');
  if (reasons.has('size')) why.push('已按文件大小分开，每份 JSON 不超过 1 MiB。');
  if (reasons.has('count')) why.push('每份最多 600 题。');
  const pick = node('select');
  selectList(pick,parts.map(({first,last},i)=>[i,'第 '+(i+1)+' 份 · '+(first===last?'第 '+first+' 题':'第 '+first+'–'+last+' 题')]),0);
  const detail = node('p','small');
  detail.setAttribute('role','status');
  pick.onchange = ()=>{
    const {first,last,bytes} = parts[Number(pick.value)];
    detail.textContent = (last-first+1)+' 题 · '+bytes.toLocaleString('zh-CN')+' 字节';
  };
  pick.onchange();
  const save = btn('下载所选 JSON',()=>{
    const i=Number(pick.value);
    downloadFile(base+'-'+partFile(i,parts.length),parts[i].json,'application/json;charset=utf-8');
  },'button outline compact','down');
  showParts(group('export-parts',
    node('h3','',questions.length+' 题分为 '+parts.length+' 份'),
    node('p','small',why.join('')+'文件含答案和解析。解压后，在「导入题库」逐份选择 JSON。'),
    group('action-row',btn('下载全部 ZIP',archive,'button primary','down')),
    fieldFor('也可以只取其中一份',pick,'exercisePart'),detail,group('action-row',save)));
}

function template() {
  return btn('下载 CSV 模板',()=>downloadFile('studyloop.csv','\ufeff'+templateCSV+'\r\n','text/csv;charset=utf-8'),
    'button outline compact','down');
}

export function createDialogs({db, onImport, onRestore, onMerge, pause, temporary, onBatch}) {
  const dialog = byId('popup'), body = byId('dialogBody');
  function close() { if (dialog.open) dialog.close(); }
  function show(title,...parts) {
    pause();
    body.replaceChildren(...parts);
    byId('dialogTitle').textContent = title;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  byId('dismiss').onclick = close;

  function confirm(title, message, label, action) {
    const report = promptBox();
    const proceed = btn(label,async()=>{
      proceed.disabled = true;
      try {
        await action();
        close();
      } catch(error) { showProblem(report,error); }
      finally { proceed.disabled = false; }
    },'button danger');
    show(title,node('p','',message),report,
      group('action-row',btn('取消',close),proceed));
  }
  function exportBank(questions) {
    exportExercises(questions,box=>show('分卷导出',box));
  }
  function importBank() {
    const title = node('input');
    title.maxLength = 100;
    title.placeholder = '例如 第一周练习';
    const pick = node('input');
    pick.type = 'file';
    pick.accept = '.json,.csv,.tsv,.txt';
    const area = node('textarea');
    area.rows = 6;
    area.spellcheck = false;
    area.placeholder = '12 × (8 − 3)\n0.1 + 0.2\n1 ÷ 3';
    const report = promptBox();
    const save = btn('保存到题库',add,'button primary','plus');
    let preview = null, timer, revision = 0;
    function check() {
      preview = null;
      save.disabled = true;
      if (!area.value.trim()) { report.hidden = true; return; }
      try {
        preview = parseBank(area.value);
        const n = preview.filter(q=>q.solved).length;
        report.textContent = '识别出 ' + preview.length + ' 题，其中 ' + n +
          ' 题可自动计算。第一题为「' + preview[0].question.slice(0,75) + '」';
        report.hidden = false;
        report.className = 'info-box';
        report.setAttribute('role','status');
        save.disabled = false;
      } catch(error) { showProblem(report,error); }
    }
    function changed() {
      revision++;
      clearTimeout(timer);
      save.disabled = true;
      preview = null;
      timer = setTimeout(check,180);
    }
    area.oninput = changed;
    pick.onchange = async()=>{
      const file = pick.files[0];
      if (!file) return;
      pick.value = '';
      clearTimeout(timer);
      const here = ++revision;
      preview = null;
      save.disabled = true;
      try {
        if (file.size > BANK_LIMIT) throw new Error('题库文件最多 1 MiB');
        const raw = await file.arrayBuffer();
        if (revision !== here) return;
        area.value = new TextDecoder('utf-8',{fatal:true}).decode(raw);
        title.value = file.name.replace(/\.[^.]+$/u,'').slice(0,100);
        check();
      } catch(error) {
        if (revision === here) showProblem(report,error instanceof TypeError ?
          new Error('文件编码需要 UTF-8。也可以在表格中复制内容，直接粘贴。') : error);
      }
    };
    async function add() {
      if (!preview || save.disabled) return;
      const name = title.value.trim().normalize('NFC') || '练习 ' + shortDate() + ' · ' + (db.get().banks.length + 1);
      const bank = {id:'b-' + newId(),name,questions:preview};
      save.disabled = true;
      try {
        if (!name.isWellFormed() || name.length > 100) throw new Error('请修改题库名称，最多 100 个字符');
        await db.change(draft=>addBank(draft,bank));
        close();
        onImport(bank);
      } catch(error) {
        showProblem(report,error);
        save.disabled = false;
      }
    }
    save.disabled = true;
    const sample = btn('填入示例',()=>{
      title.value = '时间与数字';
      area.value = templateCSV;
      revision++;
      clearTimeout(timer);
      check();
    },'link');
    show('导入题库',
      node('p','small','支持 UTF-8 的 CSV、TSV、JSON，或每行一个算式的 TXT。每组最多 600 题、1 MiB。文字题需要参考答案。'),
      group('action-row',template(),sample),
      fieldFor('题库名称（可留空）',title,'bankName'),
      fieldFor('从本机选择文件',pick,'bankFile'),
      fieldFor('或直接粘贴题目',area,'bankText'), report, group('action-row', save, btn('取消',close)));
  }
  function batch(bank) {
    const area = node('textarea');
    area.rows=6;
    area.spellcheck=false;
    area.placeholder = '每行一个作答，按原题序排列';
    const report = promptBox();
    const form = fieldFor('按题号顺序粘贴你的作答',area,'answerSheet');
    const info = node('p','small','每题一行，漏答请保留空行。也可以粘贴 JSON 数组，用 null 表示跳过。选择题填字母，多选例如 AC。');
    const title = '批量批改 · ' + bank.questions.length+' 题';
    const preview = btn('查看结果',grade,'button primary','check');
    function enter() {
      show(title,node('h3','',bank.name),info,form,report,group('action-row',preview,btn('取消',close)));
      area.focus();
    }
    function grade() {
      let responses;
      try { responses=parseResponses(area.value,bank.questions); }
      catch(error) { return showProblem(report,error); }
      report.hidden=true;
      const result = evaluateBank(bank.questions,responses);
      const batchId = newId();
      const wrong = reviewQuestions(bank.questions,result);
      const output = node('p','info-box');
      const s = result.summary;
      output.textContent = '答对 '+s.correct+' 题，答错 '+s.wrong+' 题，跳过 '+s.skipped+' 题。当前为预览，还没有写入学习记录。';
      const list = group('batch-results');
      const feedback = promptBox();
      const apply = btn('计入我的练习',async()=>{
        if (apply.disabled) return;
        apply.disabled = true;
        try {
          await db.change(draft=>recordBatch(draft.records,bank.questions,responses,batchId));
          if (dialog.open && apply.isConnected) close();
          onBatch();
          notifyUser('已记录 '+s.attempted+' 次作答，跳过的题不计分');
        } catch(error) {
          showProblem(feedback,error);
          apply.disabled=false;
        }
      },'button primary','check');
      apply.disabled=!s.attempted;
      const downloads = group('action-row',btn('下载批改报告',()=>downloadFile('studyloop-report-'+shortDate()+'.md',
        renderReport(result,'md'),'text/markdown;charset=utf-8'),'button outline compact','down'));
      const parts = group('export-host');
      if (wrong.length) downloads.append(btn('导出错题',()=>exportExercises(wrong,box=>{
        parts.replaceChildren(box);
        box.querySelector('button').focus();
      }),'button outline compact','book'));
      const edit = btn('修改作答',()=>{ if (!apply.disabled || !s.attempted) enter(); },'link');
      for (const row of result.rows) {
        const item = node('details');
        const summary = node('summary');
        summary.append(node('span','chip'+(row.correct===false?' orange':''),row.number+' · '+
          (row.correct===null?'跳过':row.correct?'答对':'答错')),node('span','',row.question));
        item.append(summary,node('p','','作答为 '+(row.input||'未作答')+'。参考答案为 '+row.result));
        for (const step of row.steps) item.append(node('p','small',step));
        if (row.explanation) item.append(node('p','small',row.explanation));
        list.append(item);
      }
      show('批改预览',node('h3','',bank.name),output,group('action-row',apply,edit),feedback,downloads,parts,list);
    }
    enter();
  }
  function backup() { saveJSON('studyloop-backup-' + shortDate(),db.get()); }
  function tryRecovery() {
    const {current,old}=sampleRecovery();
    previewRecovery(JSON.stringify(old),{example:current,show,close,openData:data});
  }
  function data() {
    const state = db.get();
    const pick = node('input');
    pick.type = 'file';
    pick.accept = '.json';
    const report = promptBox();
    pick.onchange = async()=>{
      const file = pick.files[0];
      if (!file) return;
      pick.value = '';
      pick.disabled = true;
      try {
        const raw=await readBackupFile(file);
        if (!dialog.open || !pick.isConnected) return;
        previewRecovery(raw,{db,show,close,backup,onMerge,onRestore,temporary,notice:notifyUser});
      } catch(error) { showProblem(report,error); }
      finally { pick.disabled = false; }
    };
    function clearData() {
      const now = JSON.stringify(db.get());
      confirm('清空本页数据','当前页面的课程进度、自建题库、错题记录和设置都会清空。电脑上的文件仍会保留。建议先下载一份备份。',
        '确认清空',async()=>{
          await db.change(draft=>{
            if (JSON.stringify(draft) !== now) throw new Error('数据已更新，请重新打开学习数据再操作');
            Object.assign(draft,blankState());
          });
          onRestore();
          notifyUser('本页数据已清空');
        });
    }
    show('学习数据',
      node('p','',state.media.length + ' 个媒体引用 · ' + state.banks.length + ' 个自建题库 · 已练 ' + state.records.length + ' 题'),
      node('p','small', (temporary?'当前仅临时保存，关闭页面前请导出。':'每个浏览器和页面地址的存储空间可能不同。') +
        ' 备份包含文件名、进度、题库及作答记录，不含音视频内容。请妥善保管。'),
      group('action-row',btn('下载备份',backup,'button primary','down'),btn('试算两份示例',tryRecovery,'link')),
      fieldFor('从 StudyLoop 备份恢复',pick,'restoreFile'), report,
      node('p','small','先看恢复预览，可以只补入本机缺少的内容。整份替换需要单独确认。'),
      group('action-row',btn('清空本页数据',clearData,'button danger compact','trash')));
  }
  function help() {
    const repo = node('a','link','项目源码');
    repo.href = 'https://github.com/cjy-cwj/studyloop';
    repo.rel = 'noreferrer noopener';
    repo.target = '_blank';
    show('使用说明',
      node('h3','','从一节课开始'),
      node('p','small','点击播放试学，或把音视频拖到课程页。一次导入的文件按名称自然排序，最多 200 个。支持的格式取决于浏览器。重新打开时需再次选择原文件。'),
      node('h3','','找到想再听的那句话'),
      node('p','small','可把音视频和同名字幕一起导入，如 课程1.mp4 和 课程1.srt。一次最多选 200 份字幕。同名文件有多份时，批量导入会跳过。'),
      node('p','small','在播放器下展开「逐句复听」。示例课自带文字。本地课程可选择或拖入一份 UTF-8 的 SRT 或 VTT 字幕。按词搜索，点时间跳转，或复听 1、2、3、5 遍后回到原处。导出摘录会保存全部匹配句和时间。'),
      node('p','small','字幕暂存在本页，不加入学习备份。每份最多 1 MiB 和 5000 句，本页合计 5 MiB。字幕与音视频请自行匹配。'),
      node('h3','','用字幕出题'),
      node('p','small','从不同句子中选出 2 至 8 个原词，每行一个。程序按原句挖空，选项都是你填的词。可以立刻自测，或下载带答案的 JSON 题库。开始答题后，相关原句随题目和成绩保存在本机。'),
      node('h3','','每讲结束后自动做什么'),
      node('p','small','可选连播、暂停、先做随堂题或自动讲解答案。题库中的「课程」填文件名，例如 第一讲.mp4 或 第一讲。没填课程的题放在最后一讲。浏览器如限制连播，请手动点击播放。'),
      node('h3','','准备练习'),
      node('p','small','选择题填选项字母，如 B、AC。判断题填正确或错误。填空题按文字匹配。算式可以留空答案，支持四则运算、百分数和括号。自动演示和跳过均不计分。错题连续答对两次会移出待复习。'),
      node('h3','','整组批改'),
      node('p','small','点题库旁的「批量批改」，按顺序每行填一个作答，跳过请留空行。可以先查看批改报告、单独导出错题。点「计入我的练习」后才会更新作答记录。'),
      node('h3','','存储和隐私'),
      node('p','small','记录写在本机浏览器里。清理网站数据、切换设备或移动离线页面前，先导出备份。恢复时可只补入缺少的课程、题库或练习记录。整份替换会覆盖本机记录。请只使用自己有权使用的课程和练习。'),
      group('action-row',template(),repo));
  }
  byId('dataBtn').onclick = data;
  byId('helpBtn').onclick = help;
  return {confirm,importBank,batch,exportBank,tryRecovery,close};
}
