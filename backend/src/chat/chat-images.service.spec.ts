import { ConfigService } from '@nestjs/config';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { ChatImagesService } from './chat-images.service';
import { CloudinaryService } from '../uploads/cloudinary.service';

describe('ChatImagesService with an R2 client', () => {
  const config = new ConfigService({
    CHAT_R2_ENDPOINT: 'https://r2.example.invalid',
    CHAT_R2_BUCKET: 'chat-images-test',
    CHAT_R2_ACCESS_KEY_ID: 'fixture',
    CHAT_R2_SECRET_ACCESS_KEY: 'fixture',
  });
  const storage = new ChatImagesService(config, new CloudinaryService(config));
  const key = 'chat/test/photo.png';

  afterEach(() => jest.restoreAllMocks());

  it('stores and retrieves the image using the configured private bucket', async () => {
    const bytes = Buffer.from('image bytes');
    const stream = Readable.from(bytes);
    const send = jest.spyOn(
      S3Client.prototype,
      'send',
    ) as unknown as jest.SpyInstance<
      Promise<unknown>,
      [PutObjectCommand | GetObjectCommand]
    >;
    send.mockResolvedValueOnce({}).mockResolvedValueOnce({ Body: stream });

    await storage.write(key, bytes, 'image/png');
    await expect(storage.open(key)).resolves.toBe(stream);
    expect(send.mock.calls.map(([command]) => command.input)).toEqual([
      {
        Bucket: 'chat-images-test',
        Key: key,
        Body: bytes,
        ContentType: 'image/png',
      },
      { Bucket: 'chat-images-test', Key: key },
    ]);
  });

  it('distinguishes a missing object from an unavailable provider', async () => {
    jest
      .spyOn(S3Client.prototype, 'send')
      .mockRejectedValueOnce(
        Object.assign(new Error('not found'), { name: 'NoSuchKey' }),
      )
      .mockRejectedValueOnce(new Error('storage unavailable'));

    await expect(storage.open(key)).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      storage.write(key, Buffer.from('image bytes'), 'image/png'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('ChatImagesService with a Cloudinary fallback', () => {
  const config = new ConfigService({});
  const cloudinary = {
    enabled: true,
    uploadPrivate: jest.fn(),
    downloadPrivate: jest.fn(),
    asStream: (bytes: Buffer) => Readable.from(bytes),
  };
  const storage = new ChatImagesService(
    config,
    cloudinary as unknown as CloudinaryService,
  );
  const key = 'chat/test/photo.png';

  afterEach(() => jest.clearAllMocks());

  it('stores and downloads the image through Cloudinary when R2 is not configured', async () => {
    const bytes = Buffer.from('image bytes');
    cloudinary.downloadPrivate.mockResolvedValue(bytes);

    await storage.write(key, bytes, 'image/png');
    expect(cloudinary.uploadPrivate).toHaveBeenCalledWith(
      bytes,
      'chat/test/photo',
    );

    const stream = await storage.open(key);
    const chunks: Uint8Array[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk as Uint8Array));
    }
    expect(Buffer.concat(chunks)).toEqual(bytes);
    expect(cloudinary.downloadPrivate).toHaveBeenCalledWith(
      'chat/test/photo',
      'png',
    );
  });

  it('reports a missing Cloudinary image as not found', async () => {
    cloudinary.downloadPrivate.mockResolvedValue(null);
    await expect(storage.open(key)).rejects.toBeInstanceOf(NotFoundException);
  });
});
