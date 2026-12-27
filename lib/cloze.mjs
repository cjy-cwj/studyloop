import { validateBank, LETTERS } from './questions.mjs';
import { cueLabel } from './captions.mjs';

// Match the exact words supplied by the learner. Keep the original cue as
// the answer explanation and never invent a missing line or a distractor.
export function captionQuestions(cues,terms) {
  if (!Array.isArray(terms) || terms.length<2 || terms.length>8) throw Error('请选择 2 至 8 个词，每行写一个');
  const words=terms.map((raw,i)=>{
    const word=typeof raw==='string'?raw.trim().normalize('NFC'):'';
    if (!word || word.length>60 || !word.isWellFormed() || /[\0-\x1f\x7f-\x9f]/u.test(word) || !/[\p{L}\p{N}]/u.test(word)) {
      throw Error('第 '+(i+1)+' 个词需要包含文字或数字，最长 60 个字符');
    }
    return word;
  });
  const folded=words.map(w=>w.normalize('NFKC').toLowerCase());
  for (let i=0;i<words.length;i++) {
    for (let j=0;j<i;j++) {
      if (folded[i].includes(folded[j]) || folded[j].includes(folded[i])) throw Error('第 '+(j+1)+' 和第 '+(i+1)+' 个词重复或互相包含，请换一个词');
    }
  }

  const source=cues.map(c=>c.text.normalize('NFC'));
  const choices=words.map((word,i)=>{
    const matches=[];
    for (let j=0;j<source.length;j++) {
      const text=source[j];
      if (!text.includes(word) || text.length>540 || text.includes('____')) continue;
      const rest=text.replaceAll(word,'');
      if (!/[\p{L}\p{N}]/u.test(rest) || rest.toLowerCase().includes(word.toLowerCase())) continue;
      matches.push(j);
    }
    if (!matches.length) throw Error('第 '+(i+1)+' 个词找不到合适的原句。请核对大小写，选有上下文的短句');
    return matches;
  });
  // If two words share a line, try to move the earlier choice to another
  // matching cue before asking the learner to pick different words.
  const used = new Map();
  function fit(i,tried) {
    for (const row of choices[i]) {
      if (tried.has(row)) continue;
      tried.add(row);
      if (!used.has(row) || fit(used.get(row),tried)) {
        used.set(row,i);
        return true;
      }
    }
    return false;
  }
  for (let i=0;i<words.length;i++) {
    if (!fit(i,new Set())) throw Error('找不到足够多的不同原句。请从另一句字幕选词，每句只出一题');
  }
  const blanks = [...used.entries()].sort(([a],[b])=>a-b);
  const items=blanks.map(([row,i])=>{
    const cue=cues[row], original=source[row], word=words[i];
    const when=cueLabel(cue.startMs);
    const question='根据 '+when+' 的字幕补全原句。'+original.replaceAll(word,'____');
    const explanation='原句（'+when+' – '+cueLabel(cue.endMs)+'）'+original;
    return {question,answer:LETTERS[i],options:words.slice(),explanation};
  });
  return validateBank(items);
}
