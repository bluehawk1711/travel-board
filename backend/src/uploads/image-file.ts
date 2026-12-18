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

/**
 * Removes common embedded metadata segments (EXIF/XMP/comments) before storing
 * user media. Camera photos can include GPS coordinates in EXIF.
 */
export function stripImageMetadata(
  bytes: Buffer,
  contentType: string,
): Buffer {
  try {
    if (contentType === 'image/jpeg') return stripJpeg(bytes);
    if (contentType === 'image/png') return stripPng(bytes);
    if (contentType === 'image/webp') return stripWebp(bytes);
  } catch {
    return bytes;
  }
  return bytes;
}

function stripJpeg(bytes: Buffer): Buffer {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }
  const chunks: Buffer[] = [bytes.subarray(0, 2)];
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      chunks.push(bytes.subarray(offset));
      break;
    }
    const start = offset;
    while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.length) break;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(bytes.subarray(start));
      break;
    }
    if (
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7) ||
      marker === 0xd8
    ) {
      chunks.push(bytes.subarray(start, offset));
      continue;
    }
    if (offset + 2 > bytes.length) break;
    const length = bytes.readUInt16BE(offset);
    const end = offset + length;
    if (length < 2 || end > bytes.length) break;
    const drop = marker === 0xfe || (marker >= 0xe1 && marker <= 0xef);
    if (!drop) chunks.push(bytes.subarray(start, end));
    offset = end;
  }
  return Buffer.concat(chunks);
}

function stripPng(bytes: Buffer): Buffer {
  const signature = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(signature)) return bytes;
  const chunks: Buffer[] = [signature];
  let offset = 8;
  const dropped = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) {
      chunks.push(bytes.subarray(offset));
      break;
    }
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    if (!dropped.has(type)) chunks.push(bytes.subarray(offset, end));
    offset = end;
  }
  if (offset < bytes.length && offset + 12 > bytes.length) {
    chunks.push(bytes.subarray(offset));
  }
  return Buffer.concat(chunks);
}

function stripWebp(bytes: Buffer): Buffer {
  if (
    bytes.length < 12 ||
    bytes.toString('ascii', 0, 4) !== 'RIFF' ||
    bytes.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    return bytes;
  }
  const chunks: Buffer[] = [];
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const fourcc = bytes.toString('ascii', offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const end = offset + 8 + size + (size % 2);
    if (end > bytes.length) return bytes;
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      const chunk = Buffer.from(bytes.subarray(offset, end));
      if (fourcc === 'VP8X' && chunk.length >= 9) chunk[8] &= ~0x0c;
      chunks.push(chunk);
    }
    offset = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}
