import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  v2 as cloudinary,
  type UploadApiOptions,
  type UploadApiResponse,
} from 'cloudinary';
import { Readable } from 'node:stream';

/**
 * Cloudinary image storage. Used for public uploads whenever configured, and
 * as the fallback for private chat images when Cloudflare R2 is unavailable.
 */
@Injectable()
export class CloudinaryService {
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly folder: string;
  readonly enabled: boolean;

  constructor(config: ConfigService) {
    this.cloudName = config.get<string>('CLOUDINARY_CLOUD_NAME')?.trim() ?? '';
    this.apiKey = config.get<string>('CLOUDINARY_API_KEY')?.trim() ?? '';
    this.apiSecret = config.get<string>('CLOUDINARY_API_SECRET')?.trim() ?? '';
    this.folder = config.get<string>('CLOUDINARY_FOLDER')?.trim() || 'outscout';
    const configured = [this.cloudName, this.apiKey, this.apiSecret].filter(
      Boolean,
    ).length;
    if (configured > 0 && configured < 3) {
      throw new Error('Configure all three CLOUDINARY settings together.');
    }
    this.enabled = configured === 3;
    if (this.enabled) {
      cloudinary.config({
        cloud_name: this.cloudName,
        api_key: this.apiKey,
        api_secret: this.apiSecret,
        secure: true,
      });
    }
  }

  async uploadPublic(bytes: Buffer): Promise<string> {
    return (await this.uploadPublicAsset(bytes)).url;
  }

  async uploadPublicAsset(
    bytes: Buffer,
  ): Promise<{ url: string; publicId: string }> {
    if (!this.enabled) throw new Error('Cloudinary is not configured.');
    const result = await this.upload(bytes, {
      folder: this.folder,
      resource_type: 'image',
      type: 'upload',
      overwrite: false,
      unique_filename: true,
      strip_metadata: true,
    });
    if (!result.secure_url || !result.public_id)
      throw new Error('Cloudinary did not return an image URL.');
    return { url: result.secure_url, publicId: result.public_id };
  }

  async destroyPublic(publicId: string): Promise<void> {
    if (!this.enabled) return;
    await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      type: 'upload',
      invalidate: true,
    });
  }

  async destroyPrivate(publicId: string): Promise<void> {
    if (!this.enabled) return;
    await cloudinary.uploader.destroy(publicId, {
      resource_type: 'image',
      type: 'authenticated',
      invalidate: true,
    });
  }

  async uploadPrivate(bytes: Buffer, publicId: string): Promise<void> {
    if (!this.enabled) throw new Error('Cloudinary is not configured.');
    await this.upload(bytes, {
      public_id: publicId,
      resource_type: 'image',
      type: 'authenticated',
      overwrite: false,
      unique_filename: false,
    });
  }

  /** Returns null when Cloudinary reports the private asset as missing. */
  async downloadPrivate(
    publicId: string,
    format: string,
  ): Promise<Buffer | null> {
    if (!this.enabled) throw new Error('Cloudinary is not configured.');
    const url = cloudinary.utils.private_download_url(publicId, format, {
      resource_type: 'image',
      type: 'authenticated',
    });
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: 'follow',
    });
    if (response.status === 404) return null;
    if (!response.ok)
      throw new Error(`Cloudinary download failed (${response.status}).`);
    return Buffer.from(await response.arrayBuffer());
  }

  /** Converts an authenticated Cloudinary download into a readable response stream. */
  asStream(bytes: Buffer): Readable {
    return Readable.from(bytes);
  }

  private upload(
    bytes: Buffer,
    options: UploadApiOptions,
  ): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        options,
        (error, result) => {
          if (error || !result) {
            reject(
              error instanceof Error
                ? error
                : new Error('Cloudinary upload returned no result.'),
            );
            return;
          }
          resolve(result);
        },
      );
      stream.on('error', (error: unknown) =>
        reject(
          error instanceof Error
            ? error
            : new Error('Cloudinary upload stream failed.'),
        ),
      );
      stream.end(bytes);
    });
  }
}
