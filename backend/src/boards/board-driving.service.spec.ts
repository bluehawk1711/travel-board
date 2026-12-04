import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { BoardDrivingService } from './board-driving.service';
import { BoardDrivePlacesService } from './board-drive-places.service';
import type { BoardsService } from './boards.service';
import type { CatalogClient } from '../places/catalog-client.service';
import { normalizeMetadata } from './item-metadata';

const routeResponse = {
  code: 'Ok',
  routes: [
    {
      distance: 1220,
      duration: 184,
      geometry: {
        type: 'LineString',
        coordinates: [
          [75.82, 26.92],
          [75.83, 26.93],
        ],
      },
      legs: [{ distance: 1220, duration: 184 }],
    },
  ],
};

describe('BoardDrivingService', () => {
  const findOne = jest.fn();
  const originalFetch = global.fetch;
  let service: BoardDrivingService;
  let request: jest.Mock;

  beforeEach(() => {
    findOne.mockReset().mockResolvedValue({
      sections: [
        {
          id: 'day',
          items: [
            { id: 'first', type: 'PLACE', lat: 26.92, lng: 75.82 },
            { id: 'note', type: 'NOTE', lat: null, lng: null },
            { id: 'second', type: 'HOTEL', lat: 26.93, lng: 75.83 },
          ],
        },
      ],
    });
    request = jest
      .fn()
      .mockImplementation(() => Promise.resolve(Response.json(routeResponse)));
    global.fetch = request;
    const config = {
      get: () => 'https://routing.example.test/car',
    } as unknown as ConfigService;
    service = new BoardDrivingService(config, {
      findOne,
    } as unknown as BoardsService);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('routes saved stops in their order, maps their leg IDs, and deduplicates requests', async () => {
    const [route, repeated] = await Promise.all([
      service.forDay('board', 'day'),
      service.forDay('board', 'day'),
    ]);
    expect(route).toEqual(repeated);
    expect(route).toMatchObject({
      status: 'ready',
      stopCount: 2,
      distanceMeters: 1220,
      durationSeconds: 184,
      legs: [
        {
          fromId: 'first',
          toId: 'second',
          distanceMeters: 1220,
          durationSeconds: 184,
        },
      ],
    });
    expect(request).toHaveBeenCalledTimes(1);
    const [[url]] = request.mock.calls as [URL][];
    expect(url.pathname).toBe(
      '/car/route/v1/driving/75.820000,26.920000;75.830000,26.930000',
    );
    expect(url.searchParams.get('radiuses')).toBe('500;500');
  });

  it('checks board access and day ownership before contacting the router', async () => {
    findOne.mockRejectedValueOnce(new NotFoundException());
    await expect(service.forDay('private', 'day')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.forDay('board', 'outside')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(request).not.toHaveBeenCalled();
  });

  it('returns an explicit no-route result when roads do not connect the stops', async () => {
    request.mockResolvedValueOnce(
      Response.json({ code: 'NoRoute' }, { status: 400 }),
    );
    await expect(service.forDay('board', 'day')).resolves.toEqual({
      status: 'no-route',
      stopCount: 2,
    });
  });

  it('rejects geometry or legs that the product cannot safely draw', async () => {
    request.mockResolvedValueOnce(
      Response.json({
        ...routeResponse,
        routes: [{ ...routeResponse.routes[0], legs: [] }],
      }),
    );
    await expect(service.forDay('board', 'day')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});

describe('Planning metadata normalization', () => {
  it('preserves a journal entry with approved photo URLs and treats unrelated notes as ordinary notes', () => {
    expect(normalizeMetadata('NOTE', { mood: 'Good' })).toBeNull();
    expect(
      normalizeMetadata('NOTE', {
        kind: 'JOURNAL',
        mood: 'Good',
        weather: ' Clear ',
        tags: ['Weekend', 'Weekend'],
        photos: [
          'javascript:alert(1)',
          'https://images.example.test/entry.webp',
        ],
        stopId: 'invalid',
      }),
    ).toEqual({
      kind: 'JOURNAL',
      mood: 'Good',
      weather: 'Clear',
      tags: ['Weekend'],
      photos: ['https://images.example.test/entry.webp'],
      stopId: null,
    });
  });

  it('keeps place details scoped to geographic stops', () => {
    const payload = {
      kind: 'PLACE_DETAILS',
      address: ' Old Town ',
      tags: [' walk ', 'walk'],
    };
    expect(normalizeMetadata('HOTEL', payload)).toEqual({
      kind: 'PLACE_DETAILS',
      address: 'Old Town',
      tags: ['walk'],
    });
    expect(normalizeMetadata('NOTE', payload)).toBeNull();
  });
});

describe('Catalog search along a drive', () => {
  it('ranks places by road geometry and excludes places only inside the bounding box', async () => {
    const driving = {
      forDay: jest.fn().mockResolvedValue({
        status: 'ready',
        coordinates: [
          [0, 0],
          [0, 0.1],
          [0.1, 0.1],
        ],
      }),
    } as unknown as BoardDrivingService;
    const get = jest.fn().mockResolvedValue({
      items: [
        { id: 'third', longitude: 0.009, latitude: 0.03 },
        { id: 'off-route', longitude: 0.09, latitude: 0.01 },
        { id: 'first', longitude: 0.001, latitude: 0.04 },
      ],
      nextOffset: null,
    });
    const places = new BoardDrivePlacesService(driving, {
      get,
    } as unknown as CatalogClient);
    const result = await places.search('board', 'day', 2, 'Museum');
    expect(result.items.map((item) => item.id)).toEqual(['first', 'third']);
    expect(result.limited).toBe(false);
    expect(get).toHaveBeenCalledWith(
      '/places',
      expect.objectContaining({ q: 'Museum', limit: 100 }),
    );
  });
});
