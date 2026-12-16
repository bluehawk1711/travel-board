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
import { Readable } from 'node:stream';
import { dirname, resolve } from 'node:path';
import { MESSAGES } from '../common/messages';
import { UPLOAD_DIR } from '../uploads/uploads.controller';
import { CloudinaryService } from '../uploads/cloudinary.service';

@Injectable()
export class ChatImagesService {
  private readonly bucket: string;
  private readonly client?: S3Client;
  private readonly directory = `${resolve(UPLOAD_DIR)}-chat-private`;

  constructor(
    config: ConfigService,
    private readonly cloudinary = new CloudinaryService(config),
  ) {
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
        try {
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
        } catch (error) {
          if (!this.cloudinary.enabled) throw error;
        }
      }
      if (this.cloudinary.enabled) {
        const target = this.cloudinaryTarget(key);
        if (!target) throw new Error('Chat image key has no file extension.');
        await this.cloudinary.uploadPrivate(bytes, target.publicId);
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
    if (this.client) {
      try {
        const { Body } = await this.client.send(
          new GetObjectCommand({ Bucket: this.bucket, Key: key }),
          { abortSignal: AbortSignal.timeout(8000) },
        );
        if (Body && 'pipe' in Body) return Body;
        if (!this.cloudinary.enabled) {
          throw new ServiceUnavailableException(
            MESSAGES.CHAT.IMAGE_UNAVAILABLE,
          );
        }
      } catch (error) {
        if (!this.cloudinary.enabled) {
          if (
            error instanceof Error &&
            (error.name === 'NoSuchKey' ||
              ('code' in error && error.code === 'ENOENT'))
          ) {
            throw new NotFoundException(MESSAGES.CHAT.IMAGE_NOT_FOUND);
          }
          throw new ServiceUnavailableException(
            MESSAGES.CHAT.IMAGE_UNAVAILABLE,
          );
        }
      }
    }

    if (this.cloudinary.enabled) {
      try {
        const target = this.cloudinaryTarget(key);
        if (!target) throw new Error('Chat image key has no file extension.');
        const bytes = await this.cloudinary.downloadPrivate(
          target.publicId,
          target.format,
        );
        if (!bytes) throw new NotFoundException(MESSAGES.CHAT.IMAGE_NOT_FOUND);
        return this.cloudinary.asStream(bytes);
      } catch (error) {
        if (error instanceof NotFoundException) throw error;
        throw new ServiceUnavailableException(MESSAGES.CHAT.IMAGE_UNAVAILABLE);
      }
    }

    try {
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

  private cloudinaryTarget(key: string) {
    const match = /^(.*)\.([a-z0-9]+)$/i.exec(key);
    if (!match?.[1] || !match[2]) return null;
    return { publicId: match[1], format: match[2].toLowerCase() };
  }
}
