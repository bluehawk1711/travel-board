import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createReadStream } from 'node:fs';
import { access, mkdir, writeFile } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { dirname, resolve } from 'node:path';
import { MESSAGES } from '../common/messages';
import { UPLOAD_DIR } from '../uploads/uploads.controller';

@Injectable()
export class ChatImagesService {
  private readonly bucket: string;
  private readonly client?: S3Client;
  private readonly directory = `${resolve(UPLOAD_DIR)}-chat-private`;

  constructor(config: ConfigService) {
    const endpoint = config.get<string>('CHAT_R2_ENDPOINT')?.trim();
    this.bucket = config.get<string>('CHAT_R2_BUCKET')?.trim() ?? '';
    const accessKeyId = config.get<string>('CHAT_R2_ACCESS_KEY_ID')?.trim();
    const secretAccessKey = config
      .get<string>('CHAT_R2_SECRET_ACCESS_KEY')
      ?.trim();
    if (!endpoint && !this.bucket && !accessKeyId && !secretAccessKey) return;
    if (!endpoint || !this.bucket || !accessKeyId || !secretAccessKey) {
      throw new Error('Configure all four CHAT_R2 settings together.');
    }
    const url = new URL(endpoint);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    ) {
      throw new Error('CHAT_R2_ENDPOINT must be an HTTPS origin.');
    }
    this.client = new S3Client({
      region: 'auto',
      endpoint: url.origin,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }

  async write(key: string, bytes: Buffer, contentType: string): Promise<void> {
    try {
      if (this.client) {
        await this.client.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            Body: bytes,
            ContentType: contentType,
          }),
          { abortSignal: AbortSignal.timeout(8000) },
        );
        return;
      }
      const path = resolve(this.directory, key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, bytes);
    } catch {
      throw new ServiceUnavailableException(MESSAGES.CHAT.IMAGE_UNAVAILABLE);
    }
  }

  async open(key: string): Promise<Readable> {
    try {
      if (this.client) {
        const { Body } = await this.client.send(
          new GetObjectCommand({ Bucket: this.bucket, Key: key }),
          {
            abortSignal: AbortSignal.timeout(8000),
          },
        );
        if (Body && 'pipe' in Body) return Body;
        throw new ServiceUnavailableException(MESSAGES.CHAT.IMAGE_UNAVAILABLE);
      }
      const path = resolve(this.directory, key);
      await access(path);
      return createReadStream(path);
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'NoSuchKey' ||
          ('code' in error && error.code === 'ENOENT'))
      ) {
        throw new NotFoundException(MESSAGES.CHAT.IMAGE_NOT_FOUND);
      }
      throw new ServiceUnavailableException(MESSAGES.CHAT.IMAGE_UNAVAILABLE);
    }
  }
}
