// Keep the distributed HTML and embedded app byte-stable. Only the website
// gets static links, usable even when the app's script cannot start.
export function pageScript(source,hosted) {
  const start='  // @standalone-start\n', end='  // @standalone-end\n';
  const first=source.split(start), last=first[1]?.split(end);
  if(first.length!==2 || first[0].includes(end) || last?.length!==2) throw Error('Missing or duplicate standalone section');
  return first[0]+(hosted?'':last[0])+last[1];
}

export function downloadLinks(version) {
  if(!/^\d+\.\d+\.\d+$/u.test(version)) throw Error('Expected a stable release version');
  const base='https://github.com/cjy-cwj/studyloop/releases/download/v'+version+'/';
  return '<nav class="inline site-tools" aria-label="下载 StudyLoop">'+
    '<a class="link" href="'+base+'StudyLoop.html">下载离线版</a>'+
    '<a class="link" href="'+base+'studyloop-skill.zip">下载 Skill</a>'+
    '<details><summary class="link">备用下载</summary>'+
    '<div class="inline"><a href="./StudyLoop.html" download>离线网页 ↓</a>'+
    '<a href="./studyloop-skill.zip" download>Skill ZIP ↓</a></div></details></nav>';
}
