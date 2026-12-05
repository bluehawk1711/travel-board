import { expect, test, type Browser, type Page } from "@playwright/test";

const api = process.env.OUTCASTS_E2E_API_URL ?? "http://localhost:4000";
const password = "outcasts-e2e-disposable-password";
type User = { user: { email: string }; accessToken: string };

async function signIn(
  browser: Browser,
  baseURL: string | undefined,
  user: User,
) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(user.user.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeVisible({ timeout: 30_000 });
  return { context, page };
}

async function addNote(page: Page, title: string) {
  await page.getByRole("button", { name: "Add item", exact: true }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /Item type/ }).click();
  await page.getByRole("menuitemradio", { name: "Note", exact: true }).click();
  await sheet.getByLabel("Name", { exact: true }).fill(title);
  await sheet
    .getByLabel("Note", { exact: true })
    .fill("Meet by the entrance before lunch.");
  await sheet.getByRole("button", { name: "Add item", exact: true }).click();
  await expect(page.getByText(title, { exact: true })).toBeVisible({ timeout: 15_000 });
}

async function openLegacyEditor(page: Page) {
  await page.getByRole("tab", { name: "Itinerary", exact: true }).click();
  await page.getByRole("tabpanel", { name: "Itinerary", exact: true })
    .getByText("Manage days and board items", { exact: true }).click();
}

test("owner and editor can plan in the same private board", async ({
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(360_000);
  const stamp = Date.now();
  async function register(role: string) {
    const response = await request.post(`${api}/auth/register`, {
      data: {
        name: `QA ${role}`,
        email: `qa-${role}-${stamp}@outcasts.invalid`,
        password,
      },
    });
    expect(response.ok()).toBeTruthy();
    return (await response.json()) as User;
  }
  const owner = await register("owner");
  const editor = await register("editor");
  const buddy = await register("buddy");
  const viewer = await register("viewer");
  const auth = { Authorization: `Bearer ${owner.accessToken}` };
  const first = await signIn(browser, baseURL, owner);
  const second = await signIn(browser, baseURL, editor);
  const anonymous = await browser.newContext({ baseURL });
  let boardPath: string | undefined;
  try {
    await first.page.goto("/boards/new");
    await first.page
      .getByLabel("Title", { exact: true })
      .fill("Jaipur weekend");
    await first.page.getByLabel("Destination", { exact: true }).fill("Jaipur");
    await first.page.getByLabel("Start date", { exact: true }).fill("2030-02-16");
    await first.page.getByLabel("End date", { exact: true }).fill("2030-02-16");
    await expect(first.page.getByLabel("Number of days", { exact: true })).toHaveValue("1");
    await first.page.getByRole("button", { name: "Currency", exact: true }).click();
    await first.page.getByRole("menuitemradio", { name: "EUR", exact: true }).click();
    for (const [person, name] of [[editor, "QA editor"], [buddy, "QA buddy"]] as const) {
      await first.page.getByLabel("Travel buddies", { exact: true }).fill(person.user.email);
      await first.page.getByRole("button", { name, exact: true }).click({ timeout: 20_000 });
      await expect(first.page.getByRole("button", { name: `Remove ${name}`, exact: true })).toBeVisible();
    }
    await first.page
      .getByRole("button", { name: "Private", exact: true })
      .click();
    await first.page
      .getByRole("button", { name: "Create new trip", exact: true })
      .click();
    await first.page.waitForURL(/\/boards\/[0-9a-f-]{36}$/);
    boardPath = new URL(first.page.url()).pathname;
    const created = await request.get(`${api}${boardPath}`, { headers: auth });
    expect(await created.json()).toMatchObject({
      currency: "EUR",
      startDate: "2030-02-16",
      endDate: "2030-02-16",
      reminderDays: 3,
      sections: [{ title: "Day 1" }],
    });
    const buddyBoard = await request.get(`${api}${boardPath}`, {
      headers: { Authorization: `Bearer ${buddy.accessToken}` },
    });
    expect(await buddyBoard.json()).toMatchObject({ role: "EDITOR" });
    const viewerAdded = await request.post(`${api}${boardPath}/members`, {
      data: { email: viewer.user.email, role: "VIEWER" },
      headers: auth,
    });
    expect(viewerAdded.ok()).toBeTruthy();
    await second.page.goto(boardPath);
    await openLegacyEditor(first.page);
    await openLegacyEditor(second.page);
    await expect(
      second.page.getByRole("button", { name: "Add section", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await first.page
      .getByRole("button", { name: "Add section", exact: true })
      .click();
    const sheet = first.page.getByRole("dialog");
    await expect(sheet.getByLabel("Section name")).toHaveValue("Day 2");
    await sheet
      .getByRole("button", { name: "Add section", exact: true })
      .click();
    await expect(
      second.page.getByRole("button", { name: "Day 2", exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await addNote(second.page, "Lunch near the palace");
    await expect(
      first.page.getByText("Lunch near the palace", { exact: true }),
    ).toBeVisible({ timeout: 20_000 });

    await second.context.setOffline(true);
    await addNote(first.page, "Meet at the station after the tour");
    await second.context.setOffline(false);
    await expect(
      second.page.getByText("Meet at the station after the tour", {
        exact: true,
      }),
    ).toBeVisible({ timeout: 20_000 });

    const current = await request.get(`${api}${boardPath}`, { headers: auth });
    expect(current.ok()).toBeTruthy();
    const persisted = (await current.json()) as { sections: { id: string }[] };
    const denied = await request.post(`${api}${boardPath}/items`, {
      headers: { Authorization: `Bearer ${viewer.accessToken}` },
      data: {
        type: "NOTE",
        title: "Denied write",
        sectionId: persisted.sections[0].id,
      },
    });
    expect(denied.status()).toBe(403);
    expect((await anonymous.request.get(`${api}${boardPath}`)).status()).toBe(
      404,
    );

    await second.page.reload();
    await openLegacyEditor(second.page);
    await expect(
      second.page.getByText("Lunch near the palace", { exact: true }),
    ).toBeVisible();
    await first.page.getByRole("button", { name: "Account menu" }).click();
    await first.page
      .getByRole("menuitem", { name: "Sign out", exact: true })
      .click();
    await expect(
      first.page.getByRole("button", { name: "Account menu" }),
    ).toHaveCount(0);
    expect(
      (
        await first.context.request.post(`${api}/auth/refresh`, { data: {} })
      ).status(),
    ).toBe(401);
  } finally {
    if (boardPath)
      await request.delete(`${api}${boardPath}`, { headers: auth });
    await Promise.all([owner, editor, buddy, viewer].map(({ accessToken, user }) => request.post(`${api}/users/me/delete-account`, {
      headers: { Authorization: `Bearer ${accessToken}` }, data: { email: user.email, password },
    })));
    await Promise.all([
      first.context.close(),
      second.context.close(),
      anonymous.close(),
    ]);
  }
});
