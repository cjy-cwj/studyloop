import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import { makeZip } from './archive.mjs';
import { pageScript, downloadLinks } from './web-page.mjs';

const root = fileURLToPath(new URL('..',import.meta.url));
const read = async name=>(await readFile(resolve(root,name),'utf8')).replaceAll('\r\n','\n');
const checking = process.argv.slice(2).includes('--check');
const version = JSON.parse(await read('package.json')).version;
async function write(name,value,tracked=false) {
  const path = resolve(root,name);
  if (checking && tracked) {
    const file = await readFile(path);
    if (!file.equals(Buffer.from(value))) throw new Error('Out of date: ' + name + '. Run npm run build.');
    return;
  }
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,value);
}

// All modules use named exports and one-line, relative imports. Keep the
// offline file self-contained. No loader, transpiler or package install.
async function pack(files) {
  const modules = await Promise.all(files.map(async path=>{
    const source = (await read(path+'.mjs'))
      .replace(/^import \{[^{}]*\} from '(\.{1,2}\/[^']+)';\n/gmu,'')
      .replace(/^export (?=(?:async )?(?:const|function) )/gmu,'');
    if (/^(?:import |export )/mu.test(source) || /<\/script/iu.test(source)) throw Error('Unsupported module: '+path);
    return '// '+path+'\n'+source.trim();
  }));
  const js = modules.join('\n\n')+'\n';
  new Script("'use strict';\n"+js);
  return js;
}
const html = (await read('app/page.html')).replaceAll('@@VERSION@@',version);
const css = await read('app/style.css');
const hostedCss = css+'\n'+await read('app/hosted.css');
const bundled = await pack(['lib/arithmetic','lib/questions','lib/parts','lib/zip','lib/session','lib/report','lib/queue','lib/store','lib/recovery','lib/captions','lib/transcripts','lib/cloze',
  'app/lessons','app/art','app/dom','app/player','app/recovery-view','app/tools','app/practice','app/listening','app/ui']);
function inlinePage(js,links='') {
  new Script("'use strict';\n"+js);
  const csp = "'sha256-"+createHash('sha256').update(js).digest('base64')+"'";
  return html.replace('@@DOWNLOADS@@',links).replace('@@SCRIPTS@@',csp)
    .replace('@@STYLE@@',()=>'<style>\n'+(links ? hostedCss : css)+'</style>')
    .replace('@@APP@@',()=>'<script type="module">'+js+'</script>');
}
const script=pageScript(bundled,false);
const page=inlinePage(script);
const hosted=inlinePage(pageScript(bundled,true),downloadLinks(version));
const external = html.replace('@@DOWNLOADS@@','').replace('@@SCRIPTS@@',"'self'").replace("style-src 'unsafe-inline'", "style-src 'self' 'unsafe-inline'")
  .replace('@@STYLE@@','<link rel="stylesheet" href="studyloop.css">')
  .replace('@@APP@@','<script type="module" src="studyloop.js"></script>');
await write('StudyLoop.html',page,true);
await write('dist/site/index.html',hosted);
await write('dist/site/StudyLoop.html',page);
await write('dist/site/.nojekyll','');
await write('dist/extension/studyloop.html',external);
await write('dist/extension/studyloop.js',script);
await write('dist/extension/studyloop.css',css);
const cli = await read('bin/studyloop.mjs');
if (!cli.includes("const version = '"+version+"';")) throw new Error('Update CLI version');
const scriptPart = cli.replace(/^#![^\n]+\n/u,'')
  .replace(/^import \{[^{}]*\} from '(\.{1,2}\/[^']+)';\n/gmu,'');
const raw = await pack(['lib/arithmetic','lib/questions','lib/parts','lib/report','lib/queue','lib/store','lib/recovery','lib/captions','lib/cloze']);
const helper = '#!/usr/bin/env node\n'+raw+'\n'+scriptPart;
const output = 'skills/studyloop/';
const skill = new Map();
for (const name of ['SKILL.md','agents/openai.yaml']) skill.set('studyloop/'+name,await read(output+name));
for (const [name,contents] of [
  ['scripts/studyloop.mjs',helper],
  ['assets/math.txt',await read('examples/math.txt')],
  ['assets/answers.json',await read('examples/answers.json')],
  ['assets/questions.csv',await read('examples/课后练习.csv')],
  ['assets/intro.vtt',await read('examples/intro.vtt')],
  ['LICENSE',await read('LICENSE')]
]) {
  await write(output+name,contents,true);
  skill.set('studyloop/'+name,contents);
}
const zip = makeZip(skill);
await write('dist/site/studyloop-skill.zip',zip);
const assets = new Map([['StudyLoop.html',page],['studyloop-skill.zip',zip]]);
const sums = [...assets].map(([name,data])=>createHash('sha256').update(data).digest('hex')+'  '+name+'\n').join('');
await write('dist/site/SHA256SUMS.txt',sums);
console.log('StudyLoop '+version+' · '+Buffer.byteLength(page)+' bytes · '+(checking?'checked':'built'));
