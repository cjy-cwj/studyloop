#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseBank, BANK_LIMIT, sourceQuestion } from '../lib/questions.mjs';
import { parseResponses, evaluateBank, reviewQuestions, renderReport } from '../lib/report.mjs';
import { renderReviewParts } from '../lib/parts.mjs';
import { parseCaptions, cueReport } from '../lib/captions.mjs';
import { captionQuestions } from '../lib/cloze.mjs';
import { MAX_STATE } from '../lib/store.mjs';
import { compareBackups } from '../lib/recovery.mjs';

const version = '0.3.0';
const help = `StudyLoop ${version}
  node studyloop.mjs BANK [--answers FILE] [--format text|md|json|review] [--part list|N]
  node studyloop.mjs --captions FILE [--find WORDS] [--format text|md|json]
  node studyloop.mjs --captions FILE --term WORD --term WORD [--term WORD] --format json
  node studyloop.mjs --compare-backups CURRENT BACKUP [--format text|json]
  node studyloop.mjs --help
  node studyloop.mjs --version

BANK 为 UTF-8 CSV、TSV、JSON 或每行一个算式的文本。
--answers 接受等长 JSON 数组或每行一个作答的文本。空行 / null 表示跳过。
--format review 只导出答错的题，全部答对时 questions 为空。
--part list 列出错题分卷和范围，--part 1 只导出第一份。仅适用于 --format review。
--captions 读取 UTF-8 SRT 或 WebVTT，--find 按同一句中所有关键词匹配。可用 - 表示标准输入。
--term 指定 2 至 8 个字幕原词，为每个词选一句字幕，输出可导入的选择题 JSON。
--compare-backups 只读比较两份 StudyLoop 备份。按向第一份补入第二份的方向统计，已有记录以第一份为准。
任一文件名可用 - 从标准输入读取。结果写到标准输出，文件不会被修改。`;

async function readInput(name,limit=BANK_LIMIT) {
  const stream = name==='-'?process.stdin:createReadStream(name);
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size>limit) throw new Error(limit===BANK_LIMIT?'每个输入最多 1 MiB':'备份过大');
    chunks.push(chunk);
  }
  try { return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)); }
  catch { throw new Error('请将输入另存为 UTF-8'); }
}

async function main() {
  const {values,positionals} = parseArgs({
    allowPositionals:true, strict:true, options:{
      help:{type:'boolean',short:'h'},version:{type:'boolean',short:'v'},
      captions:{type:'string'},find:{type:'string'},term:{type:'string',multiple:true},
      answers:{type:'string',short:'a'},format:{type:'string',short:'f',default:'text'},part:{type:'string'},
      'compare-backups':{type:'boolean'}
    }
  });
  if (values.help) return help;
  if (values.version) return version;
  if (values['compare-backups']) {
    if (positionals.length!==2 || positionals.some(f=>!f) || positionals.every(f=>f==='-') ||
        ['part','answers','captions','term','find'].some(k=>values[k]!==undefined) ||
        !['text','json'].includes(values.format)) {
      throw Error('请用 --compare-backups 当前.json 备份.json，可选 --format text 或 json。标准输入只能使用一次');
    }
    const input=[];
    for(const path of positionals) {
      try { input.push(await readInput(path,MAX_STATE*3)); }
      catch { throw Error('无法读取第 '+(input.length+1)+' 份备份，请检查文件、大小和 UTF-8 编码'); }
    }
    return compareBackups(input[0],input[1],values.format);
  }
  if (values.part!==undefined && (values.captions!==undefined || values.format!=='review')) {
    throw Error('--part 仅适用于题库批改的 --format review');
  }
  if (values.captions!==undefined) {
    if (!values.captions || positionals.length || values.answers!==undefined) throw Error('字幕模式请只指定一个字幕文件，不可同时指定题库或作答');
    if (!['text','md','json'].includes(values.format)) throw Error('字幕只支持 text、md、json');
    if (values.term) {
      if (values.format!=='json' || values.find!==undefined) throw Error('字幕出题请使用 --format json，不可同时使用 --find');
      const items=captionQuestions(parseCaptions(await readInput(values.captions)),values.term);
      return JSON.stringify({questions:items.map(sourceQuestion)},null,2);
    }
    return cueReport(parseCaptions(await readInput(values.captions)),values.find,values.format);
  }
  if (values.find!==undefined || values.term) throw Error('请使用 --captions 指定字幕文件');
  if (positionals.length!==1 || !positionals[0]) throw new Error('请指定一个题库文件。用 --help 查看用法');
  if (!['text','md','json','review'].includes(values.format)) throw new Error('可选格式为 text、md、json、review');
  if (values.answers==='' || values.format==='review' && !values.answers) throw new Error('请使用 --answers 指定作答文件');
  if (values.answers==='-' && positionals[0]==='-') throw new Error('标准输入只能使用一次');
  const questions = parseBank(await readInput(positionals[0]));
  const answers = values.answers?parseResponses(await readInput(values.answers),questions):null;
  const report = evaluateBank(questions,answers);
  if (values.format==='review') {
    return renderReviewParts(reviewQuestions(questions,report),values.part);
  }
  return renderReport(report,values.format);
}

try { console.log(await main()); }
catch(error) {
  const message = error.code==='ENOENT'?'输入文件不存在':error.code==='EISDIR'?'输入路径应是文件':error.message;
  console.error('StudyLoop · '+message.replace(/[\u0000-\u001f\u007f-\u009f]/gu,' ').slice(0,360));
  process.exitCode = 1;
}
