import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MESSAGES } from '../common/messages';
import { PlacesService } from './places.service';

describe('PlacesService — place details card', () => {
  const PLACE_ID = 'ChIJmO4nM45Z2oARB61u8318Z2c';

  const config = {
    getOrThrow: jest.fn().mockReturnValue('test-key'),
    get: jest.fn(),
  };
  const originalFetch = global.fetch;
  let service: PlacesService;
  let errorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockImplementation((key: string) =>
      key === 'PLACES_PROVIDER'
        ? 'google'
        : key === 'GOOGLE_PLACES_API_KEY'
          ? 'test-key'
          : undefined,
    );
    errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    service = new PlacesService(config as unknown as ConfigService);
  });

  afterEach(() => {
    errorSpy.mockRestore();
    global.fetch = originalFetch;
  });

  describe('provider selection', () => {
    it('works without a Google Maps key or configured provider', () => {
      config.get.mockReturnValue(undefined);
      const keyless = new PlacesService(config as unknown as ConfigService);
      expect(keyless.providerName).toBe('osm');
    });

    it('selects OpenStreetMap when PLACES_PROVIDER=osm', () => {
      config.get.mockReturnValueOnce('osm');
      const osmService = new PlacesService(config as unknown as ConfigService);
      expect(osmService.providerName).toBe('osm');
    });

    it('falls back to OpenStreetMap for an unknown provider', () => {
      config.get.mockReturnValueOnce('mapbox');
      const fallback = new PlacesService(config as unknown as ConfigService);
      expect(fallback.providerName).toBe('osm');
    });
  });

  const googlePayload = {
    id: PLACE_ID,
    displayName: { text: 'Blue Bottle Coffee' },
    formattedAddress: '66 Mint St, San Francisco, CA 94103, USA',
    location: { latitude: 37.78, longitude: -122.4 },
    types: ['cafe', 'restaurant'],
    primaryTypeDisplayName: { text: 'Cafe' },
    rating: 4.5,
    userRatingCount: 1234,
    priceLevel: 'PRICE_LEVEL_MODERATE',
    googleMapsUri: 'https://maps.google.com/?cid=1',
    websiteUri: 'https://bluebottlecoffee.com',
    editorialSummary: { text: 'Great coffee and pastries.' },
    regularOpeningHours: {
      weekdayDescriptions: ['Monday: 7:00 AM - 6:00 PM'],
    },
    photos: [{ name: 'places/abc/photos/def' }],
    reviews: [
      {
        authorAttribution: { displayName: 'Ada' },
        rating: 5,
        text: { text: 'A lovely spot for a slow morning.' },
        publishTime: '2025-01-01T00:00:00Z',
      },
    ],
  };

  it('maps the Google payload without server-side caching', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(googlePayload),
    });

    const details = await service.getDetails(PLACE_ID);

    expect(details).toMatchObject({
      placeId: PLACE_ID,
      name: 'Blue Bottle Coffee',
      categoryLabel: 'Cafe',
      priceLevel: 'PRICE_LEVEL_MODERATE',
      summary: 'Great coffee and pastries.',
      websiteUri: 'https://bluebottlecoffee.com',
      mapsUri: 'https://maps.google.com/?cid=1',
      location: { lat: 37.78, lng: -122.4 },
      openingHours: ['Monday: 7:00 AM - 6:00 PM'],
      photos: ['places/abc/photos/def'],
    });
    expect(details.reviews).toHaveLength(1);
    expect(details.reviews[0]).toMatchObject({
      author: 'Ada',
      rating: 5,
      publishedAt: '2025-01-01T00:00:00Z',
    });
    expect(global.fetch).toHaveBeenCalledTimes(1);

    await service.getDetails(PLACE_ID);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('maps an upstream failure to DETAILS_FAILED (502)', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
      text: () => Promise.resolve('upstream boom'),
    });

    const err = await service
      .getDetails(PLACE_ID)
      .catch((caught: unknown) => caught);

    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getResponse()).toBe(
      MESSAGES.PLACES.DETAILS_FAILED,
    );
    expect((err as HttpException).getStatus()).toBe(HttpStatus.BAD_GATEWAY);
  });

  it('rejects a malformed place id before any network call', async () => {
    global.fetch = jest.fn();

    const err = await service
      .getDetails('not a place id!')
      .catch((caught: unknown) => caught);

    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect((err as HttpException).getResponse()).toBe(
      MESSAGES.PLACES.DETAILS_INVALID,
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
