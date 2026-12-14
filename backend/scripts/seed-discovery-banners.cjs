/* Seed a small, image-backed discovery carousel from the dedicated catalog. */
const { Client } = require('pg');

const entries = [
  {
    id: 'f623f7a7-c9f8-44de-9a87-44f377e60701',
    query: 'Rohtang Pass',
    match: 'rohtang pass',
    title: 'Escape the Cold, Find Your Winter',
    description: 'Snowy trails, high mountain air and unforgettable escapes.',
    badge: 'Winter outings', icon: 'winter', position: 0,
  },
  {
    id: 'f623f7a7-c9f8-44de-9a87-44f377e60702',
    query: 'Jaisalmer Fort',
    match: 'jaisalmer fort',
    title: 'Chase the Golden Hour',
    description: 'Desert forts, old streets and slow evenings in Rajasthan.',
    badge: 'Desert escapes', icon: 'desert', position: 1,
  },
  {
    id: 'f623f7a7-c9f8-44de-9a87-44f377e60703',
    query: 'Palolem Beach',
    match: 'palolem beach',
    title: 'Take the Scenic Way to the Sea',
    description: 'Quiet coves, coastal trails and unhurried beach days.',
    badge: 'Coastal days', icon: 'coast', position: 2,
  },
];

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must point to the Outcasts application database.');
  const placesUrl = new URL(process.env.PLACES_API_URL || 'http://localhost:4001');
  const rows = [];

  for (const entry of entries) {
    const url = new URL('/places', placesUrl);
    url.searchParams.set('q', entry.query);
    url.searchParams.set('limit', '20');
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error(`Places API returned ${response.status} while looking up ${entry.query}.`);
    const result = await response.json();
    const place = result.items?.find((item) => item.name.toLowerCase() === entry.match);
    if (!place?.city?.slug || !place.primaryImageUrl) {
      throw new Error(`The Places catalog needs an image-backed ${entry.query} record before seeding banners.`);
    }
    rows.push({ ...entry, imageUrl: place.primaryImageUrl, citySlug: place.city.slug });
  }

  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query('begin');
    for (const row of rows) {
      await db.query(
        `insert into discovery_banners (id, title, description, image_url, badge, icon, city_slug, position, active)
         values ($1, $2, $3, $4, $5, $6, $7, $8, true)
         on conflict (id) do nothing`,
        [row.id, row.title, row.description, row.imageUrl, row.badge, row.icon, row.citySlug, row.position],
      );
    }
    await db.query('commit');
  } catch (error) {
    await db.query('rollback');
    throw error;
  } finally {
    await db.end();
  }
  console.log(`Discovery carousel ready (${rows.length} curated, image-backed banners). Existing admin edits were preserved.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
