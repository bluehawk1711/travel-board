import { stripImageMetadata } from './image-file';

function jpegSegment(marker: number, data: Buffer) {
  const header = Buffer.alloc(4);
  header[0] = 0xff;
  header[1] = marker;
  header.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([header, data]);
}

function pngChunk(type: string, data: Buffer) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  return Buffer.concat([length, body, Buffer.alloc(4)]);
}

function webpChunk(fourcc: string, data: Buffer) {
  const header = Buffer.alloc(8);
  header.write(fourcc, 0, 'ascii');
  header.writeUInt32LE(data.length, 4);
  const padding = data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0);
  return Buffer.concat([header, data, padding]);
}

describe('stripImageMetadata', () => {
  it('removes EXIF and comment segments from JPEG while keeping image data', () => {
    const app0 = jpegSegment(0xe0, Buffer.from('JFIF'));
    const exif = jpegSegment(0xe1, Buffer.from('Exif GPS secret'));
    const comment = jpegSegment(0xfe, Buffer.from('private note'));
    const scan = Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]);
    const input = Buffer.concat([
      Buffer.from([0xff, 0xd8]),
      app0,
      exif,
      comment,
      scan,
    ]);
    const output = stripImageMetadata(input, 'image/jpeg');
    expect(output.includes(Buffer.from('Exif'))).toBe(false);
    expect(output.includes(Buffer.from('private note'))).toBe(false);
    expect(output.includes(Buffer.from('JFIF'))).toBe(true);
    expect(output.subarray(-scan.length).equals(scan)).toBe(true);
  });

  it('removes PNG text and EXIF chunks but keeps image chunks', () => {
    const signature = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const ihdr = pngChunk('IHDR', Buffer.alloc(13, 1));
    const text = pngChunk('tEXt', Buffer.from('GPS=secret'));
    const exif = pngChunk('eXIf', Buffer.from('Exif secret'));
    const iend = pngChunk('IEND', Buffer.alloc(0));
    const output = stripImageMetadata(
      Buffer.concat([signature, ihdr, text, exif, iend]),
      'image/png',
    );
    expect(output.includes(Buffer.from('GPS=secret'))).toBe(false);
    expect(output.includes(Buffer.from('Exif secret'))).toBe(false);
    expect(output.includes(Buffer.from('IHDR'))).toBe(true);
    expect(output.includes(Buffer.from('IEND'))).toBe(true);
  });

  it('removes WebP EXIF chunks and clears the EXIF feature flag', () => {
    const vp8x = webpChunk(
      'VP8X',
      Buffer.from([0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    );
    const exif = webpChunk('EXIF', Buffer.from('Exif secret'));
    const image = webpChunk('VP8 ', Buffer.from([1, 2, 3]));
    const body = Buffer.concat([vp8x, exif, image]);
    const header = Buffer.alloc(12);
    header.write('RIFF', 0, 'ascii');
    header.writeUInt32LE(body.length + 4, 4);
    header.write('WEBP', 8, 'ascii');
    const output = stripImageMetadata(
      Buffer.concat([header, body]),
      'image/webp',
    );
    expect(output.includes(Buffer.from('EXIF'))).toBe(false);
    expect(output.includes(Buffer.from('Exif secret'))).toBe(false);
    expect(output.readUInt32LE(4)).toBe(output.length - 8);
    expect(output[20] & 0x0c).toBe(0);
    expect(output.includes(Buffer.from('VP8 '))).toBe(true);
  });
});
