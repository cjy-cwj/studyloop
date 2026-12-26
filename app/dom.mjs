export const byId = id => document.getElementById(id);
export function node(tag, css, text) {
  const item = document.createElement(tag);
  if (css) item.className = css;
  if (text !== undefined) item.textContent = text;
  return item;
}
export function ico(key) {
  const gap = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(gap,'svg');
  const use = document.createElementNS(gap,'use');
  svg.setAttribute('class','ico');
  svg.setAttribute('aria-hidden','true');
  use.setAttribute('href','#i-' + key);
  svg.append(use);
  return svg;
}
export function btn(text, action, css = 'button outline', glyph = '') {
  const b = node('button',css);
  b.type = 'button';
  if (glyph) b.append(ico(glyph));
  if (text) b.append(text);
  b.onclick = action;
  return b;
}
export function iconButton(text, action, glyph) {
  const b = btn('', action, 'icon-btn', glyph);
  b.title = text;
  b.setAttribute('aria-label',text);
  return b;
}
export function group(css, ...parts) {
  const el = node('div',css);
  el.append(...parts);
  return el;
}
export function selectList(el, entries, current) {
  el.replaceChildren(...entries.map(([key,label])=>new Option(label,String(key))));
  el.value = String(current);
}
export function fieldFor(label, el, id) {
  el.id = id;
  const title = node('label','',label);
  title.htmlFor = el.id;
  return group('field',title,el);
}
export function timeLabel(time) {
  const seconds = Math.max(0, Math.floor(time || 0));
  const minutes = Math.floor(seconds / 60);
  return [ ...(minutes >= 60 ? [Math.floor(minutes/60)] : []), minutes % 60, seconds % 60]
    .map(n => String(n).padStart(2,'0')).join(':');
}
export function downloadFile(name, data, mime) {
  const ref = URL.createObjectURL(new Blob([data],{type:mime}));
  const link = node('a');
  link.href = ref;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(ref),30000);
}
export function shortDate() {
  const now = new Date();
  return [now.getFullYear(),now.getMonth()+1,now.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
}
