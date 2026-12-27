import { createPlayer } from '../app/player.mjs';
import { mediaEntry, recordPosition } from '../lib/queue.mjs';

function fixture(variant) {
  const frames = 16000;
  const buffer = new ArrayBuffer(44+frames*2);
  const view = new DataView(buffer);
  const tag = (index,word)=>[...word].forEach((c,i)=>view.setUint8(index+i,c.charCodeAt(0)));
  const u32 = (i,value)=>view.setUint32(i,value,true);
  const u16 = (i,value)=>view.setUint16(i,value,true);
  tag(0,'RIFF'); u32(4,buffer.byteLength-8); tag(8,'WAVE'); tag(12,'fmt ');
  u32(16,16); u16(20,1); u16(22,1); u32(24,8000); u32(28,16000);
  u16(32,2); u16(34,16); tag(36,'data'); u32(40,frames*2);
  view.setUint16(140,variant,true);
  return new File([buffer],'lesson.wav',{type:'audio/wav',lastModified:1});
}

const files = [fixture(0),fixture(1),new File(['invalid'],'bad.wav',{type:'audio/wav'})];
const button = document.querySelector('#run'), list=document.querySelector('#results');
const verdict = document.querySelector('#verdict'), warning=document.querySelector('#playNotice');
function pass(message) {
  const item = document.createElement('li');
  item.textContent=message;
  list.append(item);
}
function check(ok,label) {
  if (!ok) throw new Error(label);
  pass(label);
}
function until(test,timeout=9000) {
  const start = performance.now();
  return new Promise((resolve,reject)=>{
    function poll() {
      if (test()) return resolve();
      if (performance.now()-start>timeout) return reject(new Error('等待媒体事件超时。'+warning.textContent));
      setTimeout(poll,25);
    }
    poll();
  });
}
const entries = await Promise.all(files.map(mediaEntry));
const video = ()=>document.querySelector('#stage video');
let player;
async function run() {
  list.replaceChildren();
  verdict.textContent = '运行中';
  button.disabled=true;
  player?.release();
  let plays=0;
  const ended=[], steps=[], state={media:entries,marks:{}};
  const [a,b,c] = entries;
  player = createPlayer({
    progress:(...args)=>recordPosition(state,...args),
    onRepeat:(clip,reason)=>steps.push(clip?clip.pass:reason),
    ended:id=>{ended.push(id); if (id===a.id) player.open(b,files[1],undefined,2,true);},
    chooseFiles:()=>{},onPlay:()=>{plays++;}
  });
  try {
    check(a.id!==b.id,'同名、同尺寸、同时间的文件分别记录');
    player.open(a,files[0],undefined,1,true);
    await until(()=>player.isRunning() && video().currentTime>0.42);
    player.pause();
    const mark=state.marks[a.id];
    check(mark && mark.position>=0.25 && mark.position<1.9 && !mark.complete,'播放中途暂停会保存断点');
    player.open(a,files[0],mark,2,false);
    await until(()=>video().readyState>=1 && !video().seeking && video().currentTime>0);
    check(Math.abs(video().currentTime-mark.position)<0.12 && video().paused,'重新关联后从断点载入，并等待手动播放');
    player.start();
    await until(()=>ended.length===2);
    check(plays===3 && ended.join() === [a.id,b.id].join(), '续播后自动切换下一段，每段只结束一次');
    check(state.marks[a.id].complete && state.marks[b.id].complete,'两段音频各自保留完播状态');
    player.open(a,files[0],mark,1,true);
    player.open(c,files[2],undefined,1,true);
    await until(()=>!warning.hidden && warning.textContent.length>0);
    check(ended.length===2 && !state.marks[c.id] && !player.isRunning(),'坏文件和旧事件不会误判完播');
    player.open(a,undefined,mark,1,true);
    check(!video() && !player.isRunning() && !mark.complete,'缺少原文件时等待重新关联');
    let missing=false;
    try { player.cueAt({startMs:0,endMs:500},2); } catch { missing=true; }
    check(missing && !player.isRepeating(),'文件未关联时不能误播字幕');
    delete state.marks[a.id];
    player.open(a,files[0],undefined,2,false);
    await until(()=>video().readyState>=1);
    player.cueAt({startMs:300,endMs:620});
    await until(()=>!video().seeking && state.marks[a.id]?.position>=0.29);
    check(video().paused && !state.marks[a.id].complete,'定位到 0.3 秒，不播放或记为完成');
    const middle={startMs:550,endMs:1180};
    player.cueAt(middle,3);
    await until(()=>player.isRunning() && !video().seeking && video().currentTime>0.64);
    player.pause();
    check(player.isRepeating() && !player.isRunning() && Math.abs(state.marks[a.id].position-0.3)<0.03,'暂停复听不覆盖学习断点');
    player.start();
    await until(()=>!player.isRepeating() && !video().seeking);
    check(steps.join(',')==='1,2,3,done' && !player.isRunning() && Math.abs(video().currentTime-0.3)<0.05,'三遍复听结束后暂停并返回原位置');
    steps.length=0;
    player.cueAt({startMs:1490,endMs:3000},2);
    await until(()=>!player.isRepeating() && !video().seeking);
    check(steps.join(',')==='1,2,done' && !state.marks[a.id].complete && ended.length===2 && player.id()===a.id,'末句跨过媒体结尾时不会标记完成或跳到下一讲');
    steps.length=0;
    player.cueAt(middle,5);
    await until(()=>player.isRunning() && !video().seeking);
    player.endClip();
    await until(()=>!video().seeking);
    check(steps.join(',')==='1,stop' && video().paused && Math.abs(video().currentTime-0.3)<0.05,'手动退出会立即回到复听前');
    player.cueAt(middle,3);
    await until(()=>player.isRunning() && !video().seeking);
    video().currentTime=1.58;
    await until(()=>!video().seeking);
    player.pause();
    check(!player.isRepeating() && state.marks[a.id].position>1.5,'浏览器自带进度条可跳出复听');
    player.cueAt(middle,3);
    await until(()=>player.isRunning() && !video().seeking);
    player.open(b,files[1],undefined,1,false);
    await until(()=>video().readyState>=1);
    check(!player.isRepeating() && !player.isRunning() && player.id()===b.id && ended.length===2,'切换课程使上个复听失效');
    steps.length=0;
    const demo={ id:'s1', time:2.4, frames:[['甲','A'],['乙','B'],['丙','C']], accent:'mint',icon:'case' };
    player.open(demo,null,undefined,2,false);
    player.cueAt({startMs:1750,endMs:2400},2);
    await until(()=>!player.isRepeating());
    check(steps.join(',')==='1,2,done' && ended.length===2 && !state.marks.s1?.complete,'示例课程最后一行也能复听并回到起点');
    verdict.textContent='通过 '+list.childElementCount+' 项媒体测试';
  } catch(error) {
    verdict.textContent='未通过 · '+error.message;
  } finally {
    player.release();
    button.disabled=false;
  }
}
button.onclick=run;
button.disabled=false;
button.textContent='运行媒体测试';
