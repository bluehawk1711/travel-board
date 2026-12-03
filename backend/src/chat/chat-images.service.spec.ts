import { ConfigService } from '@nestjs/config';
import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { ChatImagesService } from './chat-images.service';

describe('ChatImagesService with an R2 client', () => {
  const storage = new ChatImagesService(
    new ConfigService({
      CHAT_R2_ENDPOINT: 'https://r2.example.invalid',
      CHAT_R2_BUCKET: 'chat-images-test',
      CHAT_R2_ACCESS_KEY_ID: 'fixture',
      CHAT_R2_SECRET_ACCESS_KEY: 'fixture',
    }),
  );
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
