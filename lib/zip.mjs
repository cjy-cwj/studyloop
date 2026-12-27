// ZIP32, STORE only. No imported names enter the archive. The app generates
// numbered JSON paths; the build passes its fixed distribution file list.
const zipCrcTable = Uint32Array.from({length:256},(_,i)=>{
  let crc=i;
  for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  return crc;
});
function zipCrc(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes) crc=(crc>>>8)^zipCrcTable[(crc^byte)&255];
  return (crc^0xffffffff)>>>0;
}

export function storedZip(files) {
  if (!(files instanceof Map) || files.size<1 || files.size>3000) throw Error('Bad archive size');
  const encoder=new TextEncoder(), entries=[], paths=new Set();
  let total=22;
  for(const key of Array.from(files.keys()).sort()) {
    const segments=key.split('/');
    if(key.length>190 || segments[0]!=='studyloop' || segments.length<2 ||
      segments.some(p=>!/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/u.test(p) || p.endsWith('.')) ||
      paths.has(key.toLowerCase())) throw Error('Unexpected path in distribution');
    paths.add(key.toLowerCase());
    const name=encoder.encode(key);
    const value=files.get(key);
    const data=typeof value==='string'?encoder.encode(value):value;
    if (!(data instanceof Uint8Array)) throw Error('Expected bytes or text');
    total+=30+46+name.length*2+data.length;
    if (total>16*1024*1024) throw Error('Oversized ZIP');
    entries.push({name,data});
  }
  const buffer=new Uint8Array(total);
  const view=new DataView(buffer.buffer);
  const u16=(at,n)=>view.setUint16(at,n,true);
  const u32=(at,n)=>view.setUint32(at,n,true);
  let offset=0;
  for(const item of entries) {
    const {name,data}=item;
    item.offset=offset;
    u32(offset,0x04034b50);
    u16(offset+4,20);
    u16(offset+6,0x0800);
    u16(offset+12,0x5c21); // fixed date for reproducible archives
    u32(offset+14,zipCrc(data));
    u32(offset+18,data.length);
    u32(offset+22,data.length);
    u16(offset+26,name.length);
    buffer.set(name,offset+30);
    buffer.set(data,offset+30+name.length);
    offset+=30+name.length+data.length;
  }
  const index=offset;
  for(const {name,offset:source} of entries) {
    u32(offset,0x02014b50);
    u16(offset+4,20);
    buffer.set(buffer.subarray(source+4,source+30),offset+6);
    u32(offset+42,source);
    buffer.set(name,offset+46);
    offset+=46+name.length;
  }
  u32(offset,0x06054b50);
  u16(offset+8,files.size);
  u16(offset+10,files.size);
  u32(offset+12,offset-index);
  u32(offset+16,index);
  return buffer;
}
