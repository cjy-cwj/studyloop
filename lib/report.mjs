import { BANK_LIMIT, LETTERS, answerText, sourceQuestion, isRight } from './questions.mjs';

export function parseResponses(source, questions) {
  if (typeof source!=='string' || new TextEncoder().encode(source).length > BANK_LIMIT) throw new Error('作答文件最大 1 MiB');
  const raw = source.replace(/^\ufeff/u,'');
  let entries;
  if (raw.trimStart().startsWith('[')) {
    try { entries = JSON.parse(raw); } catch { throw new Error('请提供有效的 JSON 作答数组'); }
  } else entries = raw.replace(/\r\n?/gu,'\n').replace(/\n$/u,'').split('\n');
  if (!Array.isArray(entries) || entries.length !== questions.length) {
    throw new Error('需要 '+questions.length+' 个作答位置，实际收到 '+entries.length+' 个。未作答请保留空行或填 null');
  }
  return entries.map((value,i)=>{
    if (value===null) return '';
    const error = msg=>new Error('第 '+(i+1)+' 个作答：'+msg);
    if (!['string','number','boolean'].includes(typeof value) || typeof value==='number' && !Number.isFinite(value)) {
      throw error('请填写文字、数字或选项字母');
    }
    const text = String(value).normalize('NFC').trim();
    if (text.length>260 || !text.isWellFormed() || /[\u0000-\u001f]/u.test(text)) throw error('答案过长或含无效字符');
    const q = questions[i];
    if (!text || !q.options.length) return text;
    const upper = text.normalize('NFKC').toUpperCase();
    if (q.options.length===2 && q.options[0]==='正确' && q.options[1]==='错误') {
      if (['对','正确','TRUE','√'].includes(upper)) return 'A';
      if (['错','错误','FALSE','×'].includes(upper)) return 'B';
    }
    const keys = upper.replace(/[\s,，、;；|]+/gu,'');
    if (!keys || (q.kind==='single' && keys.length!==1) || new Set(keys).size!==keys.length ||
      [...keys].some(k=>!LETTERS.slice(0,q.options.length).includes(k))) throw error('请填写有效选项字母');
    return keys.split('').sort().join('');
  });
}

export function evaluateBank(questions, responses=null) {
  if (responses && responses.length!==questions.length) throw new Error('作答数量与题目不符');
  const summary = {total:questions.length, calculated:0, attempted:0, correct:0, wrong:0, skipped:0};
  const rows = questions.map((q,i)=>{
    const input = responses ? responses[i] : null;
    const correct = input ? isRight(q,input) : null;
    const status = responses===null ? 'demo' : !input ? 'skip' : correct?'correct':'wrong';
    if (q.solved) summary.calculated++;
    if (correct!==null) { summary.attempted++; summary[status]++; }
    else if (status==='skip') summary.skipped++;
    return {number:i+1,question:q.question, options:q.options,lesson:q.lesson,answer:q.answer,
      result:answerText(q),source:q.solved?'calculator':'key',input,status,correct,
      steps:q.steps,explanation:q.explanation};
  });
  return {mode:responses?'grade':'demo',summary,rows};
}

export function reviewQuestions(questions, report) {
  if (report.mode!=='grade') throw new Error('整理错题需要提供作答文件');
  return questions.filter((_,i)=>report.rows[i].status==='wrong');
}

export function reviewBank(questions, report) {
  return { questions:reviewQuestions(questions,report).map(sourceQuestion) };
}

function plain(value) {
  // Remove terminal control codes and bidirectional display overrides from human-readable reports.
  return String(value).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,' ');
}

export function renderReport(report,format='text') {
  if (format==='json') return JSON.stringify(report,null,2);
  if (format!=='text' && format!=='md') throw new Error('输出格式应为 text、md 或 json');
  const md = format==='md';
  const s = report.summary;
  const title = report.mode==='grade'?'练习批改':'答案演示';
  const desc = report.mode==='grade'?'作答 '+s.attempted+' 题，答对 '+s.correct+' 题，答错 '+s.wrong+' 题，跳过 '+s.skipped+' 题。':
    '自动计算 '+s.calculated+' 题，按参考答案展示 '+(s.total-s.calculated)+' 题。演示不计分。';
  const lines = [(md?'# ':'')+title+' · '+s.total+' 题','',desc];
  for (const item of report.rows) {
    const mark = {wrong:'答错',correct:'答对',skip:'未作答',demo:item.source==='calculator'?'自动计算':'参考答案'}[item.status];
    lines.push('',(md?'## ':'')+'第 '+item.number+' 题 · '+mark,'');
    // Indented Markdown code blocks keep imported links and HTML inert.
    const body = [item.question];
    if (item.lesson) body.push('课程  '+item.lesson);
    for (let i=0;i<item.options.length;i++) body.push(LETTERS[i]+'. '+item.options[i]);
    if (item.input) body.push('作答  '+item.input);
    body.push('答案  '+item.result);
    body.push(...item.steps);
    if (item.explanation) body.push('解析  '+item.explanation);
    for (const line of plain(body.join('\n')).split('\n')) lines.push((md?'    ':'')+line);
  }
  return lines.join('\n');
}
