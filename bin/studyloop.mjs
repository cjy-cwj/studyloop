#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseBank, BANK_LIMIT, sourceQuestion } from '../lib/questions.mjs';
import { parseResponses, evaluateBank, reviewBank, renderReport } from '../lib/report.mjs';
import { parseCaptions, cueReport } from '../lib/captions.mjs';
import { captionQuestions } from '../lib/cloze.mjs';

const version = '0.2.0';
const help = `StudyLoop ${version}
  node studyloop.mjs BANK [--answers FILE] [--format text|md|json|review]
  node studyloop.mjs --captions FILE [--find WORDS] [--format text|md|json]
  node studyloop.mjs --captions FILE --term WORD --term WORD [--term WORD] --format json
  node studyloop.mjs --help
  node studyloop.mjs --version

BANK 为 UTF-8 CSV、TSV、JSON 或每行一个算式的文本。
--answers 接受等长 JSON 数组或每行一个作答的文本。空行 / null 表示跳过。
--format review 只导出答错的题，全部答对时 questions 为空。
--captions 读取 UTF-8 SRT 或 WebVTT，--find 按同一句中所有关键词匹配。可用 - 表示标准输入。
--term 指定 2 至 8 个字幕原词，为每个词选一句字幕，输出可导入的选择题 JSON。
任一文件名可用 - 从标准输入读取。结果写到标准输出，文件不会被修改。`;

async function readInput(name) {
  const stream = name==='-'?process.stdin:createReadStream(name);
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size>BANK_LIMIT) throw new Error('每个输入最多 1 MiB');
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
      answers:{type:'string',short:'a'},format:{type:'string',short:'f',default:'text'}
    }
  });
  if (values.help) return help;
  if (values.version) return version;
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
  return values.format==='review'?JSON.stringify(reviewBank(questions,report),null,2):renderReport(report,values.format);
}

try { console.log(await main()); }
catch(error) {
  const message = error.code==='ENOENT'?'输入文件不存在':error.code==='EISDIR'?'输入路径应是文件':error.message;
  console.error('StudyLoop · '+message.replace(/[\u0000-\u001f\u007f-\u009f]/gu,' ').slice(0,360));
  process.exitCode = 1;
}
