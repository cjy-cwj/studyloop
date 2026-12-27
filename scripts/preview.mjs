import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const port=49774;
const root=new URL('../',import.meta.url);
const files=new Map([
  ['/','StudyLoop.html'],
  ['/checks/media.html','checks/media.html'],
  ['/checks/media.mjs','checks/media.mjs'],
  ['/app/player.mjs','app/player.mjs'],
  ['/app/dom.mjs','app/dom.mjs'],
  ['/app/art.mjs','app/art.mjs'],
  ['/lib/captions.mjs','lib/captions.mjs'],
  ['/lib/queue.mjs','lib/queue.mjs']
]);
const server=createServer(async(req,res)=>{
  const fail=code=>{res.writeHead(code);res.end();};
  if (req.headers.host!=='127.0.0.1:'+port || req.method!=='GET') return fail(403);
  const path=files.get(req.url);
  if (!path) return fail(404);
  try {
    const body=await readFile(new URL(path,root));
    res.writeHead(200,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'Content-Type':(path.endsWith('.mjs')?'text/javascript':'text/html')+'; charset=utf-8'});
    res.end(body);
  } catch {fail(404);}
});
server.listen(port,'127.0.0.1',()=>{
  console.log('http://127.0.0.1:49774/');
  console.log('http://127.0.0.1:49774/checks/media.html');
  console.log('Type stop and press Enter to close.');
});
process.stdin.on('data',value=>{
  if (String(value).trim()==='stop') {server.close();process.stdin.pause();}
});
