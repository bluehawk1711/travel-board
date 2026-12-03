import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";

const api = process.env.OUTCASTS_E2E_API_URL ?? "http://localhost:4000";
const password = "outcasts-e2e-disposable-password";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page
    .getByRole("main")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Account menu" }),
  ).toBeVisible();
}

test("messages persist across retries, reconnect and conversation types", async ({
  browser,
  baseURL,
  request,
}) => {
  const stamp = Date.now();
  async function register(name: string) {
    const email = `${name.toLowerCase()}-${stamp}@outcasts.invalid`;
    const response = await request.post(`${api}/auth/register`, {
      data: { name, email, password },
    });
    expect(response.status()).toBe(201);
    const { user, accessToken } = (await response.json()) as {
      user: { id: string };
      accessToken: string;
    };
    return {
      id: user.id,
      name,
      email,
      headers: { Authorization: `Bearer ${accessToken}` },
    };
  }

  const sender = await register("Marina");
  const recipient = await register("Sasha");
  const outsider = await register("Robin");
  const sendContext = await browser.newContext({ baseURL });
  const receiveContext = await browser.newContext({ baseURL });
  const senderPage = await sendContext.newPage();
  const recipientPage = await receiveContext.newPage();

  async function createConversation(data: object) {
    const response = await request.post(`${api}/chat/conversations`, {
      headers: sender.headers,
      data,
    });
    expect(response.status()).toBe(201);
    return (await response.json()).id as string;
  }

  async function send(conversation: string, body: string) {
    const response = await request.post(
      `${api}/chat/conversations/${conversation}/messages`,
      {
        headers: sender.headers,
        data: { body, clientId: randomUUID() },
      },
    );
    expect(response.status()).toBe(201);
    return (await response.json()).id as number;
  }

  try {
    const direct = await createConversation({
      type: "DIRECT",
      userId: recipient.id,
    });
    const group = await createConversation({
      type: "GROUP",
      memberIds: [recipient.id],
      name: "Palace weekend",
    });
    await Promise.all([
      signIn(senderPage, sender.email),
      signIn(recipientPage, recipient.email),
    ]);
    await Promise.all([
      senderPage.goto(`/chat?user=${recipient.id}`),
      recipientPage.goto(`/chat?user=${sender.id}`),
    ]);

    const body = "Let's meet at the palace on Saturday.";
    const url = `${api}/chat/conversations/${direct}/messages`;
    let droppedResponse = false;
    await senderPage.route(url, async (route) => {
      if (route.request().method() !== "POST" || droppedResponse)
        return route.continue();
      droppedResponse = true;
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      await route.abort();
    });
    await senderPage
      .getByRole("textbox", { name: "Message", exact: true })
      .fill(body);
    await senderPage
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    await expect(
      recipientPage.getByText(body, { exact: true }).last(),
    ).toBeVisible();
    await expect(
      senderPage.getByRole("textbox", { name: "Message", exact: true }),
    ).toHaveValue(body);
    await senderPage
      .getByRole("button", { name: "Retry message", exact: true })
      .click();
    await expect(
      senderPage.getByRole("textbox", { name: "Message", exact: true }),
    ).toHaveValue("");

    await receiveContext.setOffline(true);
    await send(direct, "Take the 9 a.m. train.");
    await receiveContext.setOffline(false);
    await expect(
      recipientPage.getByText("Take the 9 a.m. train.", { exact: true }).last(),
    ).toBeVisible({ timeout: 20_000 });
    await recipientPage.reload();
    await expect(
      recipientPage.getByText(body, { exact: true }).last(),
    ).toBeVisible();

    const historyResponse = await request.get(url, {
      headers: recipient.headers,
    });
    expect(historyResponse.status()).toBe(200);
    expect(
      (await historyResponse.json()).items.filter(
        (message: { body: string }) => message.body === body,
      ),
    ).toHaveLength(1);
    expect(
      (await request.get(url, { headers: outsider.headers })).status(),
    ).toBe(403);

    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+mq3sAAAAASUVORK5CYII=",
      "base64",
    );
    const imageUrl = `${api}/chat/conversations/${direct}/images`;
    let imageMessage:
      { id: number; hasImage: boolean; body: string } | undefined;
    await senderPage.route(imageUrl, async (route) => {
      if (imageMessage) return route.continue();
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      imageMessage = await response.json();
      await route.abort();
    });
    await senderPage
      .getByLabel("Choose a photo", { exact: true })
      .setInputFiles({
        name: "trip-photo.png",
        mimeType: "image/png",
        buffer: png,
      });
    await senderPage
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    const photo = recipientPage.getByRole("img", {
      name: "Photo shared in chat",
      exact: true,
    });
    await expect(photo).toBeVisible();
    await expect
      .poll(() =>
        photo.evaluate((element: HTMLImageElement) => element.naturalWidth),
      )
      .toBe(1);
    await expect(
      senderPage.getByText("trip-photo.png", { exact: true }),
    ).toBeVisible();
    await senderPage
      .getByRole("button", { name: "Retry message", exact: true })
      .click();
    await expect(
      senderPage.getByText("trip-photo.png", { exact: true }),
    ).toHaveCount(0);

    expect(imageMessage).toEqual(
      expect.objectContaining({ hasImage: true, body: "" }),
    );
    const images = (
      await (await request.get(url, { headers: recipient.headers })).json()
    ).items.filter((item: { hasImage: boolean }) => item.hasImage);
    expect(images).toHaveLength(1);
    const imagePath = `${url}/${images[0].id}/image`;
    const file = await request.get(imagePath, { headers: recipient.headers });
    expect(file.headers()["cache-control"]).toBe("private, no-store");
    expect(await file.body()).toEqual(png);
    expect(
      (await request.get(imagePath, { headers: outsider.headers })).status(),
    ).toBe(403);
    const anonymous = await browser.newContext();
    try {
      expect((await anonymous.request.get(imagePath)).status()).toBe(401);
    } finally {
      await anonymous.close();
    }
    await recipientPage.reload();
    await expect(photo).toBeVisible();

    const wrongImage = await request.post(imageUrl, {
      headers: sender.headers,
      multipart: {
        clientId: randomUUID(),
        file: {
          name: "invalid.png",
          mimeType: "image/png",
          buffer: Buffer.from("not an image"),
        },
      },
    });
    expect(wrongImage.status()).toBe(400);
    const imageUpload = () => ({
      clientId: randomUUID(),
      body: "Board photo",
      file: { name: "board.png", mimeType: "image/png", buffer: png },
    });
    expect(
      (
        await request.post(imageUrl, {
          headers: outsider.headers,
          multipart: imageUpload(),
        })
      ).status(),
    ).toBe(403);

    const groupMessage = await send(group, "Pack comfortable shoes.");
    const wrongRead = await request.post(
      `${api}/chat/conversations/${direct}/read`,
      {
        headers: recipient.headers,
        data: { lastMessageId: groupMessage },
      },
    );
    expect(wrongRead.status()).toBe(400);
    const groupHistory = await request.get(
      `${api}/chat/conversations/${group}/messages`,
      { headers: recipient.headers },
    );
    expect((await groupHistory.json()).items).toContainEqual(
      expect.objectContaining({ id: groupMessage }),
    );

    const board = await request.post(`${api}/boards`, {
      headers: sender.headers,
      data: { title: "Board chat acceptance", visibility: "PUBLIC" },
    });
    const boardId = (await board.json()).id as string;
    try {
      const boardChat = await request.get(`${api}/chat/boards/${boardId}`, {
        headers: sender.headers,
      });
      expect(boardChat.status()).toBe(200);
      const conversation = (await boardChat.json()).id as string;
      expect(
        (
          await request.get(`${api}/chat/boards/${boardId}`, {
            headers: outsider.headers,
          })
        ).status(),
      ).toBe(200);
      await send(conversation, "The group leaves at sunrise.");
      const boardPhoto = await request.post(
        `${api}/chat/conversations/${conversation}/images`,
        {
          headers: sender.headers,
          multipart: imageUpload(),
        },
      );
      expect(boardPhoto.status()).toBe(201);
      const boardPhotoPath = `${api}/chat/conversations/${conversation}/messages/${(await boardPhoto.json()).id}/image`;
      expect(
        (
          await request.get(boardPhotoPath, { headers: outsider.headers })
        ).status(),
      ).toBe(200);
      const privacy = await request.patch(`${api}/boards/${boardId}`, {
        headers: sender.headers,
        data: { visibility: "PRIVATE" },
      });
      expect(privacy.status()).toBe(200);
      expect(
        (
          await request.get(boardPhotoPath, { headers: outsider.headers })
        ).status(),
      ).toBe(403);
      expect(
        (
          await request.get(
            `${api}/chat/conversations/${conversation}/messages`,
            { headers: outsider.headers },
          )
        ).status(),
      ).toBe(403);
      expect(
        (
          await request.get(
            `${api}/chat/conversations/${conversation}/messages`,
            { headers: sender.headers },
          )
        ).status(),
      ).toBe(200);
    } finally {
      await request.delete(`${api}/boards/${boardId}`, {
        headers: sender.headers,
      });
    }
  } finally {
    await Promise.all([sendContext.close(), receiveContext.close()]);
  }
});
