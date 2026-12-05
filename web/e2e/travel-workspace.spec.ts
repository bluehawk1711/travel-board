import { expect, test, type APIResponse } from "@playwright/test";
import { DEFAULT_ITINERARY_SETTINGS } from "@travel-board/shared";

const api = process.env.OUTCASTS_E2E_API_URL ?? "http://localhost:4000";
const password = "outcasts-e2e-disposable-password";

test.use({ actionTimeout: 20_000 });

async function json(response: APIResponse) {
  expect(response.ok(), (await response.text()).slice(0, 500)).toBeTruthy();
  return response.json();
}

test("the trip workspace persists a revisit, layout, schedule, expenses and a revocable presentation", async ({ page, request, playwright }, info) => {
  test.setTimeout(420_000);
  const capture = (name: string, fullPage = true) => page.screenshot({ path: info.outputPath(name + ".png"), fullPage, style: "nextjs-portal { display: none }" });
  const registered = await json(await request.post(api + "/auth/register", { data: {
    name: "Workspace QA", email: "workspace-" + Date.now() + "@outcasts.invalid", password,
  } }));
  const { user, accessToken } = registered;
  const headers = { Authorization: "Bearer " + accessToken };
  const anonymous = await playwright.request.newContext();
  let path = "";
  try {
    const catalog = await json(await request.get(api + "/places/catalog?q=Amber&limit=5"));
    const place = catalog.items.find((entry: { name: string }) => entry.name === "Amber Fort");
    expect(place).toBeTruthy();
    const trip = await json(await request.post(api + "/boards", { headers, data: {
      title: "Royal Rajasthan Trail", destination: "Jaipur", description: "A weekend among Jaipur’s forts and palaces.",
      visibility: "PRIVATE", boardType: "ITINERARY", startDate: "2030-02-16", endDate: "2030-02-17",
      coverImageUrl: place.primaryImageUrl,
    } }));
    path = "/boards/" + trip.id;
    expect(trip.sections).toHaveLength(2);
    const [first, second] = trip.sections;
    const add = (sectionId: string | null, title: string) => request.post(api + path + "/items", { headers, data: {
      type: "PLACE", sectionId, title, placeId: place.id, placeCategory: "Monuments",
      lat: place.latitude, lng: place.longitude, imageUrl: place.primaryImageUrl,
      visit: { city: "Jaipur", country: "India", durationMinutes: 60, notes: "Keep this detail private" },
    } }).then(json);
    const fort = await add(first.id, place.name);
    const revisit = await add(second.id, "Amber Fort at sunset");
    const pending = await add(null, "Amber Fort panorama");
    expect(revisit.id).not.toEqual(fort.id);
    const fetched = await json(await request.get(api + path, { headers }));
    expect(fetched.sections.at(-1)).toMatchObject({ isUnscheduled: true, items: [{ id: pending.id }] });

    await page.goto("/login?next=" + encodeURIComponent(path));
    await page.getByLabel("Email", { exact: true }).fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Board", exact: true })).toHaveAttribute("aria-selected", "true", { timeout: 45_000 });
    await expect(page.getByRole("region", { name: "Trip overview", exact: true })).toContainText("2 of 3 scheduled");
    const cards = page.locator("[data-destination-card]");
    await expect(cards).toHaveCount(3);
    await page.getByRole("button", { name: "Open fullscreen canvas" }).click();
    await expect(page.getByRole("button", { name: "Exit fullscreen" })).toBeVisible();
    await capture("workspace-fullscreen", false);
    await page.keyboard.press("Escape");
    const node = page.locator('[data-destination-card="' + fort.id + '"]');
    await node.scrollIntoViewIfNeeded();
    const box = await node.boundingBox();
    expect(box).toBeTruthy();
    const changed = page.waitForResponse((response) => response.url().endsWith("/canvas/nodes") && response.request().method() === "PATCH", { timeout: 15_000 });
    await page.mouse.move(box!.x + 16, box!.y + 26);
    await page.mouse.down();
    await page.mouse.move(box!.x + 90, box!.y + 80, { steps: 10 });
    await page.mouse.up();
    expect((await changed).ok()).toBeTruthy();
    const moved = await json(await request.get(api + path, { headers }));
    const positioned = moved.sections[0].items[0];
    expect(positioned.canvasX).not.toBe(fort.canvasX);
    expect(positioned.position).toBe(fort.position);
    const stale = await request.patch(api + path + "/canvas/nodes", { headers, data: {
      nodes: [{ id: fort.id, x: 50, y: 60, expectedX: fort.canvasX, expectedY: fort.canvasY }],
    } });
    expect(stale.status()).toBe(409);
    await page.reload();
    await expect(cards).toHaveCount(3);
    const reopened = await json(await request.get(api + path, { headers }));
    expect(reopened.sections[0].items[0].canvasX).toBe(positioned.canvasX);
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture("workspace-desktop");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("tab", { name: "Board", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await capture("workspace-responsive");
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(18, 17, 16)");
    await capture("workspace-dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.setViewportSize({ width: 1280, height: 900 });

    await json(await request.patch(api + "/boards/items/" + pending.id + "/move", { headers, data: {
      sectionId: first.id, beforeId: fort.id, expectedSectionId: pending.sectionId, expectedPosition: pending.position,
    } }));
    const changedOrder = await json(await request.get(api + path, { headers }));
    expect(changedOrder.sections[0].items.map(({ id }: { id: string }) => id)).toEqual([pending.id, fort.id]);
    await expect(page.locator("[data-visit-row]").first()).toHaveAttribute("data-visit-row", pending.id, { timeout: 20_000 });
    const actions = page.getByRole("button", { name: "Actions for Amber Fort", exact: true });
    await actions.click();
    await expect(page.getByRole("menuitem", { name: "Move earlier", exact: true })).toBeEnabled({ timeout: 15_000 });
    const reordered = page.waitForResponse((response) => response.url().endsWith("/boards/items/" + fort.id + "/move") && response.request().method() === "PATCH");
    await page.getByRole("menuitem", { name: "Move earlier", exact: true }).click();
    expect((await reordered).ok()).toBeTruthy();
    const afterReorder = await json(await request.get(api + path, { headers }));
    expect(afterReorder.sections[0].items[0]).toMatchObject({ id: fort.id, canvasX: positioned.canvasX });

    await page.getByRole("tab", { name: "Map", exact: true }).click();
    const mapStops = page.getByRole("list", { name: "Map stops" }).getByRole("listitem");
    await expect(mapStops.first()).toContainText("Amber Fort");
    await expect(mapStops.nth(1)).toContainText("Amber Fort panorama", { timeout: 20_000 });
    await capture("workspace-map");

    await page.getByRole("tab", { name: "Itinerary", exact: true }).click();
    await page.getByRole("button", { name: "Generate itinerary", exact: true }).click();
    await page.getByRole("button", { name: "Preview schedule", exact: true }).click();
    await expect(page.getByRole("dialog").getByText("Amber Fort panorama", { exact: true })).toBeVisible();
    await capture("workspace-itinerary-preview");
    await page.getByRole("button", { name: "Apply itinerary", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
    const schedule = await json(await request.get(api + path + "/itinerary", { headers }));
    expect(schedule).toMatchObject({ revision: 1, outdated: false });
    const edit = { revision: 1, entry: { dayId: first.id, title: "Tea break", kind: "break", startTime: "14:00", durationMinutes: 15 } };
    await json(await request.patch(api + path + "/itinerary", { headers, data: edit }));
    expect((await request.patch(api + path + "/itinerary", { headers, data: edit })).status()).toBe(409);
    const afterEdit = await json(await request.get(api + path + "/itinerary", { headers }));
    const preview = await json(await request.post(api + path + "/itinerary/preview", { headers, data: {
      settings: DEFAULT_ITINERARY_SETTINGS, revision: afterEdit.revision, sourceRevision: afterEdit.sourceRevision,
    } }));
    expect(preview.days[0].entries.some(({ title }: { title: string }) => title === "Tea break")).toBe(true);

    await page.getByRole("tab", { name: "Budget", exact: true }).click();
    await page.getByRole("button", { name: "Budget settings", exact: true }).click();
    await page.getByLabel("Trip budget", { exact: true }).fill("5000");
    await page.getByRole("button", { name: "Save budget", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
    const expenseInput = { title: "Taxi", amountMinor: 10001, currency: "INR", category: "Transportation", status: "planned", date: "2030-02-16", sectionId: first.id };
    await page.getByRole("region", { name: "Budget workspace" }).locator("header").first()
      .getByRole("button", { name: "Add expense", exact: true }).click();
    const expenseSheet = page.getByRole("dialog");
    await expenseSheet.getByLabel("Title", { exact: true }).fill(expenseInput.title);
    await expenseSheet.getByLabel("Amount", { exact: true }).fill("100.01");
    await expenseSheet.getByRole("combobox", { name: "Category", exact: true }).selectOption({ label: expenseInput.category }, { timeout: 12_000 });
    await expenseSheet.getByRole("combobox", { name: "Trip day", exact: true }).selectOption(first.id, { timeout: 12_000 });
    const savedExpense = page.waitForResponse((response) => response.url().endsWith("/budget/expenses") && response.request().method() === "POST", { timeout: 20_000 });
    await expenseSheet.getByRole("button", { name: "Save expense", exact: true }).click();
    const expense = await (await savedExpense).json();
    expect(expense).toMatchObject({ amountMinor: 10001, status: "planned" });
    await expect(expenseSheet).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByRole("button", { name: /Taxi/ })).toBeVisible({ timeout: 20_000 });
    await capture("workspace-budget");
    await json(await request.patch(api + path + "/budget/expenses/" + expense.id, { headers, data: {
      ...expenseInput, status: "actual", paidBy: user.id, participantIds: [user.id], expectedUpdatedAt: expense.updatedAt,
    } }));
    const budget = await json(await request.get(api + path + "/budget", { headers }));
    expect(budget.summary).toMatchObject({ actual: 10001, planned: 0, remaining: 489999 });
    expect((await anonymous.get(api + path + "/budget")).status()).toBe(401);

    const shareOptions = { notes: false, travelers: false, budget: false, map: false };
    expect((await request.post(api + path + "/itinerary/share", { headers, data: shareOptions })).status()).toBe(400);
    await json(await request.patch(api + path, { headers, data: { visibility: "PUBLIC" } }));
    const { token } = await json(await request.post(api + path + "/itinerary/share", { headers, data: shareOptions }));
    const published = await json(await anonymous.get(api + "/itineraries/" + token));
    expect(JSON.stringify(published)).not.toContain("Keep this detail private");
    expect(published).toMatchObject({ travelers: [], budget: null, places: [] });
    await page.goto("/itineraries/" + token);
    await expect(page.getByRole("heading", { name: trip.title, exact: true })).toBeVisible();
    await capture("workspace-presentation");
    const pdf = await page.pdf({ path: info.outputPath("itinerary.pdf"), format: "A4" });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    await json(await request.delete(api + path + "/itinerary/share", { headers }));
    expect((await anonymous.get(api + "/itineraries/" + token)).status()).toBe(404);

    await json(await request.patch(api + "/boards/sections/" + second.id, { headers, data: { notes: "Private Day 2 note", accommodation: "Private stay" } }));
    const shorter = await json(await request.patch(api + path, { headers, data: { endDate: "2030-02-16", dayCount: 1 } }));
    expect(shorter.sections.filter((section: { isUnscheduled: boolean }) => !section.isUnscheduled)).toHaveLength(1);
    expect(shorter.sections.find((section: { isUnscheduled: boolean }) => section.isUnscheduled)).toMatchObject({
      notes: expect.stringContaining("Private Day 2 note"), items: [{ id: revisit.id, date: null }],
    });
    const publicBoard = await json(await anonymous.get(api + path));
    expect(JSON.stringify(publicBoard)).not.toContain("Private Day 2 note");
  } finally {
    if (path) await request.delete(api + path, { headers });
    await request.post(api + "/users/me/delete-account", { headers, data: { email: user.email, password } });
    await anonymous.dispose();
  }
});
