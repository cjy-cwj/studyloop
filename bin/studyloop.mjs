#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseBank, BANK_LIMIT } from '../lib/questions.mjs';
import { parseResponses, evaluateBank, reviewBank, renderReport } from '../lib/report.mjs';

const version = '0.1.0';
const help = `StudyLoop ${version}
  node studyloop.mjs BANK [--answers FILE] [--format text|md|json|review]
  node studyloop.mjs --help
  node studyloop.mjs --version

BANK 为 UTF-8 CSV、TSV、JSON 或每行一个算式的文本。
--answers 接受等长 JSON 数组或每行一个作答的文本。空行 / null 表示跳过。
--format review 只导出答错的题，全部答对时 questions 为空。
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
      answers:{type:'string',short:'a'},format:{type:'string',short:'f',default:'text'}
    }
  });
  if (values.help) return help;
  if (values.version) return version;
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
