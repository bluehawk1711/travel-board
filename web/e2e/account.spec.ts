import { expect, test } from "@playwright/test";

const api = process.env.OUTCASTS_E2E_API_URL ?? "http://localhost:4000";
const password = "outcasts-e2e-disposable-password";

test("a signed-in traveler can update and delete their own account", async ({
  page,
  request,
}) => {
  const email = `account-${Date.now()}@outcasts.invalid`;
  const name = "Disposable traveler";
  const registration = await request.post(`${api}/auth/register`, {
    data: { name, email, password },
  });
  expect(registration.status()).toBe(201);
  const { user, accessToken, refreshToken } = (await registration.json()) as {
    user: { id: string };
    accessToken: string;
    refreshToken: string;
  };
  const headers = { Authorization: `Bearer ${accessToken}` };
  const board = await request.post(`${api}/boards`, {
    data: { title: "Disposable trip", visibility: "PUBLIC" },
    headers,
  });
  expect(board.status()).toBe(201);
  const { id: boardId } = (await board.json()) as { id: string };
  const upload = await request.post(`${api}/uploads/image`, {
    headers,
    multipart: {
      file: {
        name: "avatar.png",
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+mq3sAAAAASUVORK5CYII=",
          "base64",
        ),
      },
    },
  });
  expect(upload.status()).toBe(201);
  const { url: avatarUrl } = (await upload.json()) as { url: string };
  const file = await request.get(`${api}${avatarUrl}`);
  expect(file.headers()["content-type"]).toBe("image/png");
  expect(file.headers()["x-content-type-options"]).toBe("nosniff");
  const invalidUpload = await request.post(`${api}/uploads/image`, {
    headers,
    multipart: {
      file: {
        name: "invalid.png",
        mimeType: "image/png",
        buffer: Buffer.from("This text file is not an image."),
      },
    },
  });
  expect(invalidUpload.status()).toBe(400);

  await page.goto("/login?next=%2Fsettings");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await page.waitForURL("**/settings");
  const profile = await request.patch(`${api}/users/me`, {
    data: {
      name: "Updated traveler",
      bio: "Planning in Jaipur",
      avatarUrl: `${api}${avatarUrl}`,
    },
    headers,
  });
  expect(profile.status()).toBe(200);
  const display = await request.get(`${api}/users/${user.id}`, { headers });
  expect(await display.json()).toEqual(
    expect.objectContaining({
      name: "Updated traveler",
      bio: "Planning in Jaipur",
    }),
  );

  await page
    .getByRole("button", { name: "Delete account", exact: true })
    .click();
  const sheet = page.getByRole("dialog");
  const confirmation = sheet.getByRole("button", {
    name: "Permanently delete account",
  });
  await expect(confirmation).toBeDisabled();
  await sheet.getByLabel("Confirm your email address").fill(email);
  await sheet
    .getByLabel("Current password, if you use one")
    .fill("wrong-password");
  await confirmation.click();
  await expect(sheet.getByRole("alert")).toContainText("current password");
  await sheet.getByLabel("Current password, if you use one").fill(password);
  await confirmation.click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByRole("button", { name: "Account menu" })).toHaveCount(
    0,
  );
  expect(
    (await request.get(`${api}/users/${user.id}`, { headers })).status(),
  ).toBe(404);
  expect(
    (await request.get(`${api}/boards/${boardId}`, { headers })).status(),
  ).toBe(404);
  expect(
    (
      await request.post(`${api}/auth/refresh`, { data: { refreshToken } })
    ).status(),
  ).toBe(401);
  for (const [path, title] of [
    ["/privacy", "Privacy policy"],
    ["/terms", "Terms of service"],
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: title, exact: true }),
    ).toBeVisible();
  }
});
