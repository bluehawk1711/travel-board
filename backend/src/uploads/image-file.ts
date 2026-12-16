import { BadRequestException, FileTypeValidator } from '@nestjs/common';
import { MESSAGES } from '../common/messages';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const extensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const validator = new FileTypeValidator({
  fileType: /^image\/(jpeg|png|webp|gif)$/,
  overrideMimeType: true,
});

export async function validateImageFile(file?: Express.Multer.File) {
  if (!file) throw new BadRequestException(MESSAGES.UPLOADS.NO_FILE);
  if (!(await validator.isValid(file))) {
    throw new BadRequestException(MESSAGES.UPLOADS.INVALID_TYPE);
  }
  return {
    bytes: file.buffer,
    contentType: file.mimetype,
    extension: extensions[file.mimetype],
  };
}
