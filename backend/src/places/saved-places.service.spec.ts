import { NotFoundException } from '@nestjs/common';
import { SavedPlacesService } from './saved-places.service';

const catalogPlace = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Marina Beach',
  slug: 'marina-beach',
  latitude: 13.05,
  longitude: 80.28,
  shortDescription: 'City beach',
  formattedAddress: 'Chennai',
  primaryImageUrl: null,
  city: { name: 'Chennai', slug: 'chennai' },
  region: { name: 'Tamil Nadu', slug: 'tamil-nadu' },
  country: { name: 'India', slug: 'india', isoCode: 'IN' },
  category: { name: 'Beach', slug: 'beach' },
};

function makeService() {
  const insertValues = jest.fn((value: unknown) => {
    void value;
  });
  const deleteWhere = jest.fn().mockResolvedValue(undefined);
  const rows: unknown[] = [];
  const db = {
    select: jest.fn(() => ({
      from: jest.fn(() => ({
        where: jest.fn(() => {
          const result: unknown[] & {
            orderBy?: () => {
              limit: () => { offset: () => Promise<unknown[]> };
            };
          } = Object.assign(Promise.resolve(rows), {
            orderBy: () => ({
              limit: () => ({ offset: () => Promise.resolve(rows) }),
            }),
          });
          return result;
        }),
      })),
    })),
    insert: jest.fn(() => ({
      values: jest.fn((value: unknown) => {
        insertValues(value);
        return { onConflictDoNothing: jest.fn().mockResolvedValue(undefined) };
      }),
    })),
    delete: jest.fn(() => ({ where: deleteWhere })),
  };
  const catalog = { get: jest.fn().mockResolvedValue(catalogPlace) };
  const service = new SavedPlacesService(db as never, catalog as never);
  return { service, catalog, insertValues, deleteWhere, rows };
}

describe('SavedPlacesService', () => {
  it('snapshots catalog details when saving a place', async () => {
    const { service, catalog, insertValues } = makeService();
    const result = await service.save('user-1', catalogPlace.id);

    expect(catalog.get).toHaveBeenCalledWith(`/places/${catalogPlace.id}`);
    const inserted = insertValues.mock.calls[0][0] as {
      userId: string;
      placeId: string;
      snapshot: { name: string };
    };
    expect(inserted.userId).toBe('user-1');
    expect(inserted.placeId).toBe(catalogPlace.id);
    expect(inserted.snapshot.name).toBe('Marina Beach');
    expect(result.saved).toBe(true);
  });

  it('rejects a catalog response missing required snapshot fields', async () => {
    const { service, catalog } = makeService();
    catalog.get.mockResolvedValue({ id: catalogPlace.id, name: 'Broken' });

    await expect(service.save('user-1', catalogPlace.id)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('removes a saved place for the owner', async () => {
    const { service, deleteWhere } = makeService();
    await expect(service.remove('user-1', catalogPlace.id)).resolves.toEqual({
      saved: false,
    });
    expect(deleteWhere).toHaveBeenCalled();
  });

  it('lists saved places newest-first with pagination metadata', async () => {
    const { service, rows } = makeService();
    rows.push(
      {
        placeId: catalogPlace.id,
        snapshot: catalogPlace,
        savedAt: new Date('2026-12-09T10:00:00Z'),
      },
      {
        placeId: '22222222-2222-4222-8222-222222222222',
        snapshot: catalogPlace,
        savedAt: new Date('2026-12-08T10:00:00Z'),
      },
    );

    const result = await service.list('user-1', { limit: 1, offset: 0 });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].savedAt).toBe('2026-12-09T10:00:00.000Z');
    expect(result.nextOffset).toBe(1);
  });
});
