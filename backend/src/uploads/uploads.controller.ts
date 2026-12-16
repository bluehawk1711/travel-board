import {
  Controller,
  Post,
  ServiceUnavailableException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { MAX_IMAGE_BYTES, validateImageFile } from './image-file';
import { CloudinaryService } from './cloudinary.service';
import { MESSAGES } from '../common/messages';

/** Public uploads use Cloudinary when configured; otherwise they use local disk.
 * The endpoint contract (multipart `file` → `{ url }`) is unchanged. */
export const UPLOAD_DIR =
  process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads');
mkdirSync(UPLOAD_DIR, { recursive: true });

@ApiTags('uploads')
@ApiBearerAuth('bearer')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly cloudinary: CloudinaryService) {}

  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('image')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 },
    }),
  )
  async uploadImage(@UploadedFile() file?: Express.Multer.File) {
    const { bytes, extension } = await validateImageFile(file);
    if (this.cloudinary.enabled) {
      try {
        return { url: await this.cloudinary.uploadPublic(bytes) };
      } catch {
        throw new ServiceUnavailableException(
          MESSAGES.UPLOADS.UPLOAD_UNAVAILABLE,
        );
      }
    }
    const filename = `${randomUUID()}.${extension}`;
    await writeFile(join(UPLOAD_DIR, filename), bytes, { flag: 'wx' });
    return { url: `/uploads/${filename}` };
  }
}
