import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { del, get, put } from '@vercel/blob';
import { Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';

const NAME_PATTERN = /^[a-f0-9]{32}\.(jpg|png)$/;

/** The file type is decided by the first bytes of the file, never by its name or declared type. */
function detectType(buf: Buffer): 'jpg' | 'png' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  return null;
}

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);
  private readonly dir: string;
  private readonly blobToken: string | undefined;

  constructor(config: ConfigService<Env, true>) {
    this.dir = resolve(config.get('UPLOAD_DIR', { infer: true }));
    this.blobToken = config.get('BLOB_READ_WRITE_TOKEN', { infer: true });
    if (!this.blobToken && process.env.VERCEL) {
      this.logger.error('BLOB_READ_WRITE_TOKEN is not set: photo uploads cannot work on Vercel (the disk is read-only).');
    }
  }

  /** Photos go to a private Vercel Blob store when the token is set, otherwise to the local disk (development, Docker). */
  private blobPath(name: string): string {
    return `bag-photos/${name}`;
  }

  async saveImage(file: { buffer: Buffer } | undefined): Promise<{ url: string }> {
    if (!file) throw new UnprocessableEntityException({ code: 'file_required', message: 'Send the photo in a "file" field.' });
    const type = detectType(file.buffer);
    if (!type) {
      throw new UnprocessableEntityException({ code: 'unsupported_file', message: 'Only JPEG and PNG photos are accepted.' });
    }
    // Random name: the original file name is never used.
    const name = `${randomBytes(16).toString('hex')}.${type}`;
    if (this.blobToken) {
      await put(this.blobPath(name), file.buffer, {
        access: 'private',
        addRandomSuffix: false,
        contentType: type === 'png' ? 'image/png' : 'image/jpeg',
        token: this.blobToken,
      });
    } else {
      await mkdir(this.dir, { recursive: true });
      await writeFile(join(this.dir, name), file.buffer, { flag: 'wx' });
    }
    return { url: `/uploads/${name}` };
  }

  /** True when the value is a URL this service handed out (used to validate scan.imageUrl). */
  static isUploadUrl(url: string): boolean {
    return url.startsWith('/uploads/') && NAME_PATTERN.test(url.slice('/uploads/'.length));
  }

  /** Deletes stored photos by URL. Never throws: a file that is already gone is the wanted result. */
  async removeMany(urls: string[]): Promise<void> {
    const names = urls.filter((u) => UploadsService.isUploadUrl(u)).map((u) => u.slice('/uploads/'.length));
    await Promise.all(
      names.map((name) =>
        (this.blobToken
          ? del(this.blobPath(name), { token: this.blobToken })
          : rm(join(this.dir, name), { force: true })
        ).catch(() => this.logger.warn(`Could not delete photo ${name}`)),
      ),
    );
  }

  async open(name: string) {
    if (!NAME_PATTERN.test(name)) throw new NotFoundException('Photo not found.');
    const contentType = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
    if (this.blobToken) {
      const result = await get(this.blobPath(name), { access: 'private', token: this.blobToken }).catch(() => null);
      if (!result || result.statusCode !== 200) throw new NotFoundException('Photo not found.');
      return { stream: Readable.fromWeb(result.stream as import('node:stream/web').ReadableStream), contentType };
    }
    const path = join(this.dir, name);
    try {
      await stat(path);
    } catch {
      throw new NotFoundException('Photo not found.');
    }
    return { stream: createReadStream(path), contentType };
  }
}
