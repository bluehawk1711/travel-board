import { expect, test } from "@playwright/test";

test("a seeded attraction can be found and opened from the places catalog", async ({
  page,
}) => {
  await page.goto("/places");
  const search = page.getByRole("searchbox", { name: "Search places" });
  await search.fill("hawa maha");
  const place = page.getByRole("link", { name: "Hawa Mahal", exact: true });
  await expect(place).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await place.click();
  await expect(
    page.getByRole("heading", { name: "Hawa Mahal", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Get directions" }),
  ).toHaveAttribute("href", /destination=26\./);
  await expect(
    page.getByRole("link", { name: "Source", exact: true }),
  ).toHaveAttribute("href", /commons\.wikimedia\.org/);
});
