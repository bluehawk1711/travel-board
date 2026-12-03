import {
  Controller,
  Post,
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

/** Local disk storage (dev/MVP). Swap this for R2/S3 in production — the
 * endpoint contract (multipart `file` → `{ url }`) stays the same. */
export const UPLOAD_DIR =
  process.env.UPLOAD_DIR ?? join(process.cwd(), 'uploads');
mkdirSync(UPLOAD_DIR, { recursive: true });

@ApiTags('uploads')
@ApiBearerAuth('bearer')
@Controller('uploads')
export class UploadsController {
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
    const filename = `${randomUUID()}.${extension}`;
    await writeFile(join(UPLOAD_DIR, filename), bytes, { flag: 'wx' });
    return { url: `/uploads/${filename}` };
  }
}
