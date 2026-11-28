import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const blob = vi.hoisted(() => ({ store: new Map<string, Buffer>(), put: vi.fn(), get: vi.fn(), del: vi.fn() }));
vi.mock('@vercel/blob', () => ({ put: blob.put, get: blob.get, del: blob.del }));

import { UploadsService } from './uploads.service.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

function service(values: Record<string, string | undefined>) {
  return new UploadsService({ get: (key: string) => values[key] } as never);
}

async function readAll(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

describe('UploadsService with the local disk', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ecoplus-uploads-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('saves, reads back and deletes a photo', async () => {
    const svc = service({ UPLOAD_DIR: dir });
    const { url } = await svc.saveImage({ buffer: JPEG });
    expect(UploadsService.isUploadUrl(url)).toBe(true);
    const opened = await svc.open(url.slice('/uploads/'.length));
    expect(await readAll(opened.stream as Readable)).toEqual(JPEG);
    await svc.removeMany([url]);
    await expect(svc.open(url.slice('/uploads/'.length))).rejects.toThrow('Photo not found');
    expect(blob.put).not.toHaveBeenCalled();
  });

  it('rejects a file that is not a JPEG or PNG', async () => {
    await expect(service({ UPLOAD_DIR: dir }).saveImage({ buffer: Buffer.from('not an image') })).rejects.toThrow();
  });
});

describe('UploadsService with Vercel Blob', () => {
  beforeEach(() => {
    blob.store.clear();
    blob.put.mockImplementation((path: string, body: Buffer) => {
      blob.store.set(path, body);
      return Promise.resolve({ pathname: path });
    });
    blob.get.mockImplementation((path: string) => {
      const body = blob.store.get(path);
      if (!body) return Promise.resolve(null);
      return Promise.resolve({ statusCode: 200, stream: Readable.toWeb(Readable.from([body])) });
    });
    blob.del.mockImplementation((path: string) => {
      blob.store.delete(path);
      return Promise.resolve();
    });
  });

  it('round-trips a photo through a private blob and never touches the disk', async () => {
    const svc = service({ UPLOAD_DIR: '/nonexistent/readonly', BLOB_READ_WRITE_TOKEN: 'tok' });
    const { url } = await svc.saveImage({ buffer: JPEG });
    const name = url.slice('/uploads/'.length);
    expect(blob.put).toHaveBeenCalledWith(
      `bag-photos/${name}`,
      JPEG,
      expect.objectContaining({ access: 'private', addRandomSuffix: false, contentType: 'image/jpeg', token: 'tok' }),
    );
    const opened = await svc.open(name);
    expect(opened.contentType).toBe('image/jpeg');
    expect(await readAll(opened.stream as Readable)).toEqual(JPEG);
    await svc.removeMany([url]);
    await expect(svc.open(name)).rejects.toThrow('Photo not found');
  });

  it('does not fail when deleting a photo that is already gone', async () => {
    blob.del.mockRejectedValueOnce(new Error('missing'));
    const svc = service({ BLOB_READ_WRITE_TOKEN: 'tok', UPLOAD_DIR: './x' });
    await expect(svc.removeMany(['/uploads/' + 'a'.repeat(32) + '.jpg'])).resolves.toBeUndefined();
  });
});

describe('UploadsService weigh slip files', () => {
  const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ecoplus-slips-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('saves a PDF and a JPEG, reads them back with the right type, and removes them', async () => {
    const svc = service({ UPLOAD_DIR: dir });
    const pdf = await svc.saveSlipFile({ buffer: PDF });
    const jpg = await svc.saveSlipFile({ buffer: JPEG });
    expect(pdf.key).toMatch(/^slips\/slip-[a-f0-9]{32}\.pdf$/);
    expect((await svc.openSlipFile(pdf.key)).contentType).toBe('application/pdf');
    expect((await svc.openSlipFile(jpg.key)).contentType).toBe('image/jpeg');
    expect(await readAll((await svc.openSlipFile(pdf.key)).stream as Readable)).toEqual(PDF);
    await svc.removeSlipFile(pdf.key);
    await expect(svc.openSlipFile(pdf.key)).rejects.toThrow('File not found');
  });

  it('refuses other content, whatever the name says, and keys that are not slip keys', async () => {
    const svc = service({ UPLOAD_DIR: dir });
    await expect(svc.saveSlipFile({ buffer: Buffer.from('<html></html>') })).rejects.toThrow('JPEG, PNG and PDF');
    await expect(svc.saveSlipFile(undefined)).rejects.toThrow('Send the slip');
    await expect(svc.openSlipFile('../../etc/passwd')).rejects.toThrow('File not found');
    await expect(svc.openSlipFile('slips/../x.pdf')).rejects.toThrow('File not found');
  });

  it('is not reachable through the photo route', async () => {
    const svc = service({ UPLOAD_DIR: dir });
    const { key } = await svc.saveSlipFile({ buffer: PDF });
    await expect(svc.open(key.replace('slips/', ''))).rejects.toThrow('Photo not found');
    expect(UploadsService.isUploadUrl(`/uploads/${key}`)).toBe(false);
  });
});
