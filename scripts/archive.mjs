import { storedZip } from '../lib/zip.mjs';

// Retain the stricter limits for the distributable Skill.
export function makeZip(files) {
  if (!(files instanceof Map) || files.size<1 || files.size>128) throw Error('Bad archive size');
  const result=storedZip(files);
  if (result.length>12*1024*1024) throw Error('Oversized ZIP');
  return Buffer.from(result);
}
