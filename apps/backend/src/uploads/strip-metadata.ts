/**
 * Removes location and camera metadata from a photo without re-encoding it.
 * JPEG: drops EXIF/XMP (APP1) and other application segments except the ones colour handling needs.
 * PNG: drops eXIf, tEXt, zTXt and iTXt chunks.
 * Anything that does not parse cleanly is returned unchanged.
 */
export function stripMetadata(buf: Buffer): Buffer {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8) return stripJpeg(buf);
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return stripPng(buf);
  return buf;
}

function stripJpeg(buf: Buffer): Buffer {
  const out: Buffer[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf;
    const marker = buf[i + 1]!;
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0xda) {
      out.push(buf.subarray(i));
      return Buffer.concat(out);
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return buf;
    const end = i + 2 + len;
    const dropped = marker === 0xe1 || marker === 0xed || marker === 0xfe || (marker >= 0xe3 && marker <= 0xef && marker !== 0xee);
    if (!dropped) out.push(buf.subarray(i, end));
    i = end;
  }
  return buf;
}

function stripPng(buf: Buffer): Buffer {
  const out: Buffer[] = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const end = i + 12 + len;
    if (end > buf.length) return buf;
    const type = buf.toString('latin1', i + 4, i + 8);
    if (!['eXIf', 'tEXt', 'zTXt', 'iTXt'].includes(type)) out.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') return Buffer.concat(out);
  }
  return buf;
}
