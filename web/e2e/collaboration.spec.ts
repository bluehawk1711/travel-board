import { randomUUID } from "node:crypto";
import { expect, test, type APIResponse, type Page } from "@playwright/test";

const api = process.env.OUTCASTS_E2E_API_URL ?? "http://localhost:4000";
const password = "outscout-collaboration-disposable-password";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("main").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
}

async function ok(response: APIResponse, status = 200) {
  expect(response.status(), await response.text()).toBe(status);
  return response.json();
}

test("travelers join invited groups, vote live, and duplicate a completed trip", async ({ browser, baseURL, request }) => {
  test.setTimeout(240_000);
  const suffix = randomUUID().slice(0, 7);
  async function register(label: string) {
    const name = `Collab ${label} ${suffix}`;
    const email = `${label}.${suffix}@outcasts.invalid`;
    const joined = await ok(await request.post(`${api}/auth/register`, { data: { name, email, password } }), 201);
    return { name, email, id: joined.user.id as string, headers: { Authorization: `Bearer ${joined.accessToken}` } };
  }

  const [admin, member, viewer, outsider] = await Promise.all([
    register("admin"), register("member"), register("viewer"), register("outsider"),
  ]);
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  const adminPage = await first.newPage();
  const memberPage = await second.newPage();
  const boardTitle = `Jaipur travel circle ${suffix}`;
  const groupName = `Jaipur friends ${suffix}`;

  try {
    const board = await ok(await request.post(`${api}/boards`, { headers: admin.headers, data: {
      title: boardTitle, destination: "Jaipur", visibility: "PRIVATE", boardType: "ITINERARY", dayCount: 2,
    } }), 201);
    const path = `${api}/boards/${board.id}`;
    const adminChats = await ok(await request.get(`${api}/chat/conversations`, { headers: admin.headers }));
    const trip = adminChats.find((chat: { boardId: string }) => chat.boardId === board.id);
    expect(trip).toMatchObject({ type: "BOARD", name: boardTitle });

    await Promise.all([signIn(adminPage, admin.email), signIn(memberPage, member.email)]);
    await adminPage.goto("/chat");
    await adminPage.getByRole("button", { name: "New message" }).click();
    await adminPage.getByRole("button", { name: /^Group/ }).click();
    await adminPage.getByLabel("Group name (optional)").fill(groupName);
    await adminPage.getByPlaceholder("Find people by name…").fill(member.name);
    await adminPage.getByRole("button", { name: new RegExp(member.name) }).click();
    await adminPage.getByRole("button", { name: /Create group/ }).click();
    await expect(adminPage.getByRole("heading", { name: groupName })).toBeVisible();
    const chats = await ok(await request.get(`${api}/chat/conversations`, { headers: admin.headers }));
    const group = chats.find((chat: { name: string }) => chat.name === groupName);
    expect(group).toMatchObject({ type: "GROUP", boardId: null });

    const groupInvites = `${api}/chat/conversations/${group.id}/invitations`;
    expect((await request.post(groupInvites, { headers: member.headers, data: { userIds: [outsider.id] } })).status()).toBe(403);
    await adminPage.getByRole("button", { name: "Invite members" }).click();
    await adminPage.getByLabel("Find people").fill(outsider.name);
    await adminPage.getByRole("button", { name: outsider.name, exact: true }).click();
    await adminPage.getByRole("button", { name: "Send invitations" }).click();
    await expect(adminPage.getByText("1 sent.")).toBeVisible();
    const groupInbox = await ok(await request.get(`${api}/invitations`, { headers: outsider.headers }));
    expect(groupInbox).toContainEqual(expect.objectContaining({ title: groupName, kind: "GROUP" }));
    const invitationId = groupInbox.find((entry: { title: string }) => entry.title === groupName).id;
    const invitation = `${api}/invitations/${invitationId}/respond`;
    expect((await request.post(invitation, { headers: viewer.headers, data: { accept: true } })).status()).toBe(404);
    expect((await request.get(`${api}/chat/conversations/${group.id}`, { headers: outsider.headers })).status()).toBe(403);
    expect(await ok(await request.post(invitation, { headers: outsider.headers, data: { accept: true } }), 201)).toMatchObject({ conversationId: group.id });

    await Promise.all([adminPage.goto(`/boards/${board.id}`), memberPage.goto("/chat")]);
    await expect(memberPage.getByRole("button", { name: "Invitations", exact: true })).toBeVisible();
    await adminPage.getByRole("button", { name: "Manage travelers" }).click();
    await adminPage.getByRole("button", { name: "Chat group", exact: true }).click();
    await adminPage.getByRole("button", { name: new RegExp(groupName) }).click();
    await adminPage.getByRole("button", { name: "Send invitation", exact: true }).click();
    await expect(adminPage.getByText("2 invitations sent.")).toBeVisible();
    await adminPage.getByRole("button", { name: "Travelers", exact: true }).click();
    await adminPage.getByLabel("Find travelers").fill(viewer.name);
    await adminPage.getByRole("button", { name: viewer.name, exact: true }).click();
    await adminPage.getByRole("button", { name: "Viewer", exact: true }).click();
    await adminPage.getByRole("button", { name: "Send invitation", exact: true }).click();
    await expect(adminPage.getByText("1 invitation sent.")).toBeVisible();

    await memberPage.getByRole("button", { name: /Invitations \(1\)/ }).click();
    await memberPage.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(memberPage).toHaveURL(new RegExp(`/boards/${board.id}$`));
    const viewerInbox = await ok(await request.get(`${api}/invitations`, { headers: viewer.headers }));
    await ok(await request.post(`${api}/invitations/${viewerInbox[0].id}/respond`, { headers: viewer.headers, data: { accept: true } }), 201);
    expect((await ok(await request.get(`${api}/chat/conversations`, { headers: member.headers }))).map((chat: { id: string }) => chat.id)).toContain(trip.id);
    expect((await request.get(`${api}/chat/boards/${board.id}`, { headers: outsider.headers })).status()).toBe(403);

    const firstDay = board.sections[0].id;
    const place = await ok(await request.post(`${path}/items`, { headers: member.headers, data: { sectionId: firstDay, title: "Amber Fort", type: "PLACE", lat: 26.9855, lng: 75.8513 } }), 201);
    expect((await request.post(`${path}/items`, { headers: viewer.headers, data: { sectionId: firstDay, title: "Viewer cannot add this", type: "NOTE" } })).status()).toBe(403);
    expect((await request.patch(path, { headers: member.headers, data: { visibility: "PUBLIC" } })).status()).toBe(403);
    expect((await request.post(`${path}/complete`, { headers: member.headers })).status()).toBe(403);
    expect((await request.delete(path, { headers: member.headers })).status()).toBe(403);

    await adminPage.reload();
    await adminPage.getByRole("button", { name: "Trip chat" }).click();
    await memberPage.getByRole("button", { name: "Trip chat" }).click();
    await adminPage.getByRole("button", { name: "Create poll" }).click();
    const question = "Should we add City Palace to our trip?";
    await adminPage.getByLabel("Question", { exact: true }).fill(question);
    await adminPage.getByLabel("Option 1", { exact: true }).fill("Add City Palace");
    await adminPage.getByLabel("Option 2", { exact: true }).fill("Keep this day open");
    await adminPage.getByRole("button", { name: "Post poll" }).click();
    await expect(memberPage.getByText(question, { exact: true })).toBeVisible({ timeout: 20_000 });
    await memberPage.getByRole("button", { name: /Add City Palace/ }).click();
    await expect(adminPage.getByText("1 vote", { exact: true })).toBeVisible();
    await memberPage.getByRole("button", { name: /Keep this day open/ }).click();
    await expect(memberPage.getByRole("button", { name: /Keep this day open/ })).toHaveAttribute("aria-pressed", "true");
    const history = await ok(await request.get(`${api}/chat/conversations/${trip.id}/messages`, { headers: member.headers }));
    expect(history.items.at(-1).poll).toEqual({ options: [{ label: "Add City Palace", votes: 0 }, { label: "Keep this day open", votes: 1 }], myVote: 1 });
    const pollId = history.items.at(-1).id;
    expect((await request.put(`${api}/chat/conversations/${trip.id}/polls/${pollId}/vote`, { headers: outsider.headers, data: { option: 0 } })).status()).toBe(403);
    expect((await request.get(`${api}/chat/conversations/${group.id}/polls/${pollId}`, { headers: member.headers })).status()).toBe(404);
    expect(await ok(await request.post(`${api}/chat/conversations/${group.id}/polls`, { headers: member.headers, data: {
      question: "Train or taxi?", options: ["Train", "Taxi"], clientId: randomUUID(),
    } }), 201)).toMatchObject({ poll: { myVote: null } });

    await adminPage.getByRole("button", { name: "Close chat" }).click();
    await memberPage.getByRole("button", { name: "Close chat" }).click();
    await adminPage.getByRole("button", { name: "Trip options" }).click();
    await adminPage.getByRole("menuitem", { name: "Complete trip" }).click();
    await adminPage.getByRole("button", { name: "Complete trip", exact: true }).click();
    await expect(memberPage.getByText(/This board is complete/)).toBeVisible({ timeout: 20_000 });
    expect((await request.patch(`${api}/boards/items/${place.id}`, { headers: member.headers, data: { title: "Blocked update" } })).status()).toBe(409);
    expect((await request.post(`${path}/sections`, { headers: admin.headers, data: { title: "Extra day" } })).status()).toBe(409);
    expect((await request.post(`${path}/invitations/members`, { headers: admin.headers, data: { userIds: [outsider.id], role: "EDITOR" } })).status()).toBe(409);
    expect(await ok(await request.get(`${api}/invitations`, { headers: outsider.headers }))).toEqual([]);

    await memberPage.getByRole("button", { name: "Duplicate trip", exact: true }).click();
    await expect(memberPage).not.toHaveURL(new RegExp(`/boards/${board.id}$`));
    const copyId = new URL(memberPage.url()).pathname.split("/").at(-1);
    const copy = await ok(await request.get(`${api}/boards/${copyId}`, { headers: member.headers }));
    expect(copy).toMatchObject({ role: "OWNER", completedAt: null, visibility: "PRIVATE", memberCount: 1 });
    expect(copy.sections[0].items[0]).toMatchObject({ title: "Amber Fort" });
    expect(copy.sections[0].items[0].id).not.toEqual(place.id);
    expect((await request.post(`${api}/boards/${copyId}/items`, { headers: member.headers, data: {
      sectionId: copy.sections[0].id, type: "NOTE", title: "Our new plans",
    } })).status()).toBe(201);
  } finally {
    await Promise.all([first.close(), second.close()]);
    for (const { headers, email } of [admin, member, viewer, outsider]) {
      await request.post(`${api}/users/me/delete-account`, { headers, data: { email, password } });
    }
  }
});
