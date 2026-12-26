import { crc32 } from 'node:zlib';

// ZIP32 store mode. Only the explicit distribution map enters the archive.
export function makeZip(files) {
  if (!(files instanceof Map) || files.size<1 || files.size>128) throw Error('Bad archive size');
  const parts = [], directory = [], paths = new Set();
  let offset = 0;
  for (const key of Array.from(files.keys()).sort()) {
    const segments = key.split('/');
    if (key.length>190 || segments[0]!=='studyloop' || segments.length<2 ||
      segments.some(p=>!/^[a-z0-9_-][a-z0-9_.-]*$/iu.test(p) || p.endsWith('.')) ||
      paths.has(key.toLowerCase())) throw Error('Unexpected path in distribution');
    paths.add(key.toLowerCase());
    const name = Buffer.from(key,'utf8');
    const data = Buffer.from(files.get(key));
    if (offset+data.length>12*1024*1024) throw Error('Oversized ZIP');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(0x0800,6);
    local.writeUInt16LE(0x5c21,12); // constant DOS date, 2026-01-01
    local.writeUInt32LE(crc32(data),14);
    local.writeUInt32LE(data.length,18);
    local.writeUInt32LE(data.length,22);
    local.writeUInt16LE(name.length,26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20,4);
    local.copy(central,6,4);
    central.writeUInt32LE(offset,42);
    parts.push(local,name,data);
    directory.push(central,name);
    offset += local.length + name.length + data.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.size,8);
  end.writeUInt16LE(files.size,10);
  end.writeUInt32LE(index.length,12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...parts,index,end]);
}
