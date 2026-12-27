import { byId, node, ico, btn, group, timeLabel } from './dom.mjs';
import { lessonArt } from './art.mjs';
import { gate, resumeAt } from '../lib/queue.mjs';
import { cueClip } from '../lib/captions.mjs';

export function createPlayer({progress, ended, chooseFiles, onPlay, onTime=()=>{}, onRepeat=()=>{}}) {
  const stage = byId('stage'), slider = byId('timeline'), play = byId('goPlay');
  const events = gate();
  let track = null, video = null, blobURL, running = false, loaded = false, finished = false;
  let duration = 0, position = 0, rate = 1, interval, lastTick = 0, frame = -1, savedAt = 0;
  let autoStart = false;
  let repeat = null, clipTimer;
  function notice(text) {
    byId('playNotice').textContent = text;
    byId('playNotice').hidden = !text;
  }
  function paintPlay() {
    const label = running ? '暂停' : finished ? '重播' : '播放';
    play.title = label;
    play.setAttribute('aria-label',label);
    play.replaceChildren(ico(running?'pause':finished?'loop':'play'));
    play.disabled = slider.disabled = !loaded;
  }
  function caption() {
    const next = Math.min(2, Math.floor(3 * position / duration));
    if (frame === next) return;
    frame = next;
    const [head,text] = track.frames[frame];
    const tag = node('div','poster-meta','文件管理入门  /  0' + track.id.slice(1));
    const box = group('poster-copy',tag,node('h2','',head),node('p','',text));
    const dots = group('poster-steps', ...track.frames.map((_,i)=>node('i',i===frame?'on':'')));
    const poster = group('poster ' + track.accent,box,lessonArt(track.icon),dots);
    poster.onclick = toggle;
    stage.replaceChildren(poster);
  }
  function render() {
    const unit = duration ? Math.min(1,position/duration) : 0;
    slider.value = String(unit * 100);
    slider.style.setProperty('--amount', (unit*100).toFixed(2)+'%');
    slider.setAttribute('aria-valuetext',timeLabel(position)+' / '+timeLabel(duration));
    byId('timecode').textContent = timeLabel(position) + ' / ' + timeLabel(duration);
    if (track?.frames) caption();
    onTime(position,duration,loaded);
  }
  function save(isEnd = false) {
    if (!track || !loaded || !duration || repeat) return;
    savedAt = position;
    progress(track.id,position,duration,isEnd);
  }
  function stopTick() {
    clearInterval(interval);
    clearInterval(clipTimer);
    running = false;
  }
  // Auditioning a line must not advance the playlist or replace the saved position.
  function clearClip(reason='cancel') {
    if (!repeat) return;
    const last = repeat;
    repeat = null;
    clearInterval(clipTimer);
    onRepeat(null,reason,last.count);
  }
  function moveTo(seconds) {
    position = seconds;
    finished = false;
    lastTick = performance.now();
    if (video) video.currentTime = seconds;
    render();paintPlay();
  }
  function endClip(reason='stop') {
    if (!repeat) return;
    const old = repeat;
    pause();
    clearClip(reason);
    moveTo(old.before);
    finished = old.wasFinished;
    paintPlay();
  }
  function watchClip() {
    clearInterval(clipTimer);
    if (!repeat || !video || !running) return;
    clipTimer = setInterval(()=>{
      if (video && running && repeat && !video.paused && !video.seeking && video.currentTime>=repeat.end) clipBoundary();
    },24);
  }
  function clipBoundary() {
    if (!repeat || !running) return;
    if (repeat.pass>=repeat.count) return endClip('done');
    repeat.pass++;
    onRepeat(repeat);
    moveTo(repeat.start);
    if (video?.paused) {
      stopTick();
      start();
    }
  }
  function cueAt(cue,count=0) {
    if (!loaded || !track || !duration) throw Error('请先关联课程，等待音视频加载完成');
    if (!Number.isFinite(cue?.startMs) || cue.startMs<0 || cue.startMs/1000>=duration) throw Error('这句超出了课程时长，请核对字幕');
    const plan = count ? cueClip(cue,duration,count) : null;
    pause();
    const before = repeat?.before ?? position, wasFinished = repeat?.wasFinished ?? finished;
    clearClip();
    if (plan) {
      repeat = {...plan,before,wasFinished};
      onRepeat(repeat);
    }
    moveTo(cue.startMs/1000);
    if (plan) start(); else save();
  }
  function complete() {
    if (finished || !loaded || !track) return;
    if (repeat) return clipBoundary();
    stopTick();
    position = duration;
    finished = true;
    save(true);
    render();
    paintPlay();
    ended(track.id);
  }
  function tick() {
    if (!running || video) return;
    const now = performance.now();
    position += Math.min(0.6,(now - lastTick)/1000) * rate;
    lastTick = now;
    if (repeat && position>=repeat.end) return clipBoundary();
    if (position >= duration) return complete();
    render();
    if (Math.abs(position - savedAt) >= 3) save();
  }
  function pause() {
    autoStart = false;
    if (video && !video.paused) {
      if (loaded && !video.seeking && Number.isFinite(video.currentTime)) position = video.currentTime;
      video.pause();
    }
    if (running) { stopTick(); save(); }
    paintPlay();
  }
  function release() {
    events.revoke();
    stopTick();
    clearClip();
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video = null;
    }
    if (blobURL) URL.revokeObjectURL(blobURL);
    blobURL = null;
    loaded = finished = autoStart = false;
    duration = position = savedAt = 0;
    frame = -1;
    track = null;
  }
  function failure(message) {
    stopTick();
    clearClip();
    loaded = false;
    autoStart = false;
    paintPlay();
    onTime(position,duration,false);
    notice(message);
  }
  function empty(message, action) {
    const box = group('no-file',ico('learn'),node('h2','',message),
      node('p','',action ? '重新选择上次的文件即可继续，原进度会保留。' : '支持多选或直接拖入。文件内容留在你的设备上。'),
      btn(action?'重新关联文件':'选择音视频', chooseFiles, 'button lime compact','up'));
    stage.replaceChildren(box);
  }
  function start() {
    if (!loaded || running || !track) return;
    notice('');
    if (!repeat && (finished || position >= duration - 0.01)) {
      finished = false;
      position = savedAt = 0;
      if (video) video.currentTime = 0;
      render();
    }
    if (video) {
      const selected = video;
      selected.play().catch(error=>{
        if (video !== selected || error.name === 'AbortError') return;
        notice('浏览器暂停了自动播放，请点击播放继续。');
        paintPlay();
      });
      return;
    }
    lastTick = performance.now();
    running = true;
    paintPlay();
    onPlay();
    interval = setInterval(tick,100);
  }
  function toggle() { if (running) pause(); else start(); }
  function open(course, file, mark, speed, auto = false) {
    release();
    notice('');
    stage.replaceChildren();
    track = course;
    rate = speed;
    autoStart = auto;
    if (!track || (!track.frames && !file)) {
      empty(track?'请重新关联这段课程':'添加你的第一段课程', Boolean(track));
      paintPlay(); render();
      return;
    }
    if (track.frames) {
      loaded = true;
      duration = track.time;
      position = savedAt = resumeAt(mark,duration);
      render();paintPlay();
      if (autoStart) start();
      return;
    }
    const current = events.issue();
    const media = node('video');
    media.controls = true;
    media.playsInline = true;
    media.preload = 'metadata';
    media.setAttribute('aria-label',track.name);
    const audio = file.type.startsWith('audio/') || /\.(?:mp3|m4a|opus|wav|ogg|flac|aac)$/iu.test(file.name);
    if (audio) stage.append(group('audio-plate',ico('note'),node('p','',track.name)));
    media.classList.toggle('sound',audio);
    video = media;
    media.onloadedmetadata = ()=>{
      if (!current()) return;
      if (!Number.isFinite(media.duration) || media.duration <= 0) return failure('无法读取媒体时长，请检查文件后重新选择。');
      duration = media.duration;
      position = savedAt = resumeAt(mark,duration);
      loaded = true;
      media.playbackRate = rate;
      if (position) media.currentTime = position;
      render();paintPlay();
      if (autoStart) start();
    };
    media.onplay = ()=>{
      if (!current() || !loaded) return;
      if (media.paused) return;
      running = true; finished = false; notice('');paintPlay();onPlay();
      watchClip();
    };
    media.onpause = ()=>{
      if (!current() || media.ended || !loaded || !running || !media.paused) return;
      stopTick(); position = media.currentTime;save();paintPlay();
    };
    media.ontimeupdate = ()=>{
      if (!current() || !loaded || media.seeking) return;
      position = media.currentTime;
      if (repeat && running && position>=repeat.end) return clipBoundary();
      render();
      if (running && Math.abs(position - savedAt) >= 3) save();
    };
    media.onseeking = ()=>{
      if (!current() || !loaded || !repeat) return;
      // Native controls may seek without touching the custom progress bar.
      if (Math.abs(media.currentTime-repeat.start)>0.035) clearClip();
    };
    media.onseeked = ()=>{
      if (!current() || !loaded || media.ended) return;
      position = media.currentTime;
      if (position < duration - 0.1) finished = false;
      render();paintPlay();save();
    };
    media.onended = ()=>{
      if (!current() || !running || media.error || !media.ended) return;
      if (Math.abs(media.currentTime - duration) > 0.3) return failure('播放提前停止，进度已保留。请检查文件后重新关联。');
      complete();
    };
    media.onerror = ()=>{
      if (!current()) return;
      failure('浏览器无法播放这个文件，已暂停队列并保留上次进度。请尝试其他格式。');
    };
    stage.append(media);
    blobURL = URL.createObjectURL(file);
    media.src = blobURL;
    paintPlay();render();
  }
  function seek(percent) {
    if (!loaded || !duration) return;
    clearClip();
    position = Math.min(Math.max(0, duration * percent / 100),duration);
    if (video) video.currentTime = position;
    if (position < duration) finished = false;
    lastTick = performance.now();
    render();paintPlay();
  }
  play.onclick = toggle;
  slider.oninput = ()=>seek(+slider.value);
  slider.onchange = ()=>save();
  document.addEventListener('visibilitychange', ()=>{
    if (!document.hidden) return;
    if (running && track?.frames) pause();
    else if (running) save();
  });
  return { open, pause, release, start, toggle, notice, cueAt, endClip,
    isRepeating:()=>Boolean(repeat),
    id:()=>track?.id, isRunning:()=>running, flush:()=>{ if (running) save(); },
    speed: value=>{rate = value; if (video) video.playbackRate = value;} };
}
