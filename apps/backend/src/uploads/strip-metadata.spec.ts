import { describe, expect, it } from 'vitest';
import { stripMetadata } from './strip-metadata.js';

const seg = (marker: number, body: string) => {
  const data = Buffer.from(body, 'latin1');
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([head, data]);
};

describe('stripMetadata', () => {
  it('removes EXIF (GPS) from a JPEG and keeps the image data', () => {
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, 'JFIF'), seg(0xe1, 'Exif GPS 30.0N 31.2E'), seg(0xdb, 'tables'), Buffer.from([0xff, 0xda, 0, 4, 1, 2, 9, 9, 0xff, 0xd9])]);
    const out = stripMetadata(jpeg);
    expect(out.toString('latin1')).not.toContain('GPS');
    expect(out.toString('latin1')).toContain('JFIF');
    expect(out.toString('latin1')).toContain('tables');
    expect(out.subarray(-2).equals(Buffer.from([0xff, 0xd9]))).toBe(true);
  });

  it('removes text and eXIf chunks from a PNG', () => {
    const chunk = (type: string, body: string) => {
      const data = Buffer.from(body, 'latin1');
      const head = Buffer.alloc(8);
      head.writeUInt32BE(data.length, 0);
      head.write(type, 4, 'latin1');
      return Buffer.concat([head, data, Buffer.alloc(4)]);
    };
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', 'header-bytes!'), chunk('eXIf', 'secret-gps'), chunk('tEXt', 'author'), chunk('IDAT', 'pixels'), chunk('IEND', '')]);
    const out = stripMetadata(png).toString('latin1');
    expect(out).not.toContain('secret-gps');
    expect(out).not.toContain('author');
    expect(out).toContain('pixels');
  });

  it('returns broken or unknown data unchanged', () => {
    const broken = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 1, 2]);
    expect(stripMetadata(broken).equals(broken)).toBe(true);
    expect(stripMetadata(Buffer.from('hello')).toString()).toBe('hello');
  });
});
