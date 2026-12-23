import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import {
  canonicalizeUserMentions,
  chatMessagePreview,
  formatPlaceToken,
  formatUserMentionToken,
  getMentionQuery,
  insertUserMentionToken,
  MAX_CHAT_MENTIONS,
  parseUserMentionIds,
  selectDraftMention,
  serializeDraftMentions,
  splitChatMessageMentions,
  updateDraftMentions,
} from '../../../shared/chat-mentions';
import { ChatService } from './chat.service';

const USER_ID = 'a06a9b9f-2e42-4165-af0d-0f58e4e7170e';
const OTHER_USER_ID = '23106884-9af9-4a78-afea-70530932da32';

describe('chat user mentions', () => {
  it('suggests from the caret and ignores email addresses', () => {
    expect(getMentionQuery('Hi @Zoë, ready?', 7, [])).toEqual({
      start: 3,
      end: 7,
      query: 'zoë',
    });
    expect(getMentionQuery('zoe@example', 11, [])).toBeNull();
  });

  it('preserves text after an inline mention and keeps UUIDs out of the draft', () => {
    const draft = selectDraftMention(
      'Hi @Av, ready?',
      { start: 3, end: 6 },
      [],
      { userId: USER_ID, name: 'Ava Lee' },
    );
    expect(draft.value).toBe('Hi @Ava Lee, ready?');
    expect(
      getMentionQuery(draft.value, draft.cursor, draft.mentions),
    ).toBeNull();
    expect(serializeDraftMentions(draft.value, draft.mentions)).toBe(
      `Hi ${formatUserMentionToken(USER_ID, 'Ava Lee')}, ready?`,
    );
  });

  it('shifts selected mentions for earlier edits and drops identity when their text changes', () => {
    const draft = selectDraftMention('@Av', { start: 0, end: 3 }, [], {
      userId: USER_ID,
      name: 'Ava',
    });
    const next = `Hey ${draft.value}`;
    const mentions = updateDraftMentions(draft.value, next, draft.mentions, 0);
    expect(serializeDraftMentions(next, mentions)).toBe(
      `Hey ${formatUserMentionToken(USER_ID, 'Ava')} `,
    );
    const edited = next.replace('@Ava', '@Ada');
    expect(updateDraftMentions(next, edited, mentions)).toEqual([]);
  });

  it('inserts a stable token, deduplicates IDs, and renders a readable preview', () => {
    const token = formatUserMentionToken(USER_ID, 'Ava');
    const draft = insertUserMentionToken('Let us invite', {
      userId: USER_ID,
      name: 'Ava',
    });

    expect(draft).toBe(`Let us invite ${token} `);
    expect(parseUserMentionIds(`${token} ${token}`)).toEqual([USER_ID]);
    expect(chatMessagePreview(`Hello ${token}!`)).toBe('Hello @Ava!');
  });

  it('splits user and board references while preserving surrounding text', () => {
    const body = `Hi ${formatUserMentionToken(USER_ID, 'Ava')} [[board:${OTHER_USER_ID}:Kyoto]]`;
    expect(splitChatMessageMentions(body)).toEqual([
      { kind: 'text', text: 'Hi ' },
      { kind: 'user', userId: USER_ID, name: 'Ava' },
      { kind: 'text', text: ' ' },
      { kind: 'board', boardId: OTHER_USER_ID, title: 'Kyoto' },
    ]);
  });

  it('round-trips shared place cards with title, subtitle and image', () => {
    const token = formatPlaceToken({
      placeId: OTHER_USER_ID,
      title: 'Tera zikr',
      subtitle: 'Mumbai · Live music',
      imageUrl: 'https://example.com/cover.jpg',
    });
    expect(splitChatMessageMentions(`Listen ${token}`)).toEqual([
      { kind: 'text', text: 'Listen ' },
      {
        kind: 'place',
        placeId: OTHER_USER_ID,
        title: 'Tera zikr',
        subtitle: 'Mumbai · Live music',
        imageUrl: 'https://example.com/cover.jpg',
      },
    ]);
    expect(chatMessagePreview(token)).toBe('Tera zikr');
  });

  it('replaces supplied display names with verified member names', () => {
    const body = formatUserMentionToken(USER_ID, 'Forged name');
    expect(
      canonicalizeUserMentions(body, new Map([[USER_ID, 'Verified name']])),
    ).toBe(formatUserMentionToken(USER_ID, 'Verified name'));
  });

  it('rejects mention targets that are not members of the conversation', async () => {
    const query = {
      from: jest.fn(),
      innerJoin: jest.fn(),
      leftJoin: jest.fn(),
      where: jest.fn().mockResolvedValue([]),
    };
    query.from.mockReturnValue(query);
    query.innerJoin.mockReturnValue(query);
    query.leftJoin.mockReturnValue(query);
    const transaction = { select: jest.fn().mockReturnValue(query) };
    const service = new ChatService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const resolveMentions = (
      service as unknown as {
        resolveUserMentions: (
          tx: object,
          conversationId: string,
          body: string,
          ids: string[],
        ) => Promise<{ body: string; userIds: string[] }>;
      }
    ).resolveUserMentions;

    await expect(
      resolveMentions.call(
        service,
        transaction,
        OTHER_USER_ID,
        formatUserMentionToken(USER_ID, 'Ava'),
        [USER_ID],
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uses the verified conversation member name when resolving a target', async () => {
    const query = {
      from: jest.fn(),
      innerJoin: jest.fn(),
      leftJoin: jest.fn(),
      where: jest
        .fn()
        .mockResolvedValue([{ userId: USER_ID, name: 'Verified Ava' }]),
    };
    query.from.mockReturnValue(query);
    query.innerJoin.mockReturnValue(query);
    query.leftJoin.mockReturnValue(query);
    const transaction = { select: jest.fn().mockReturnValue(query) };
    const service = new ChatService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const resolveMentions = (
      service as unknown as {
        resolveUserMentions: (
          tx: object,
          conversationId: string,
          body: string,
          ids: string[],
        ) => Promise<{ body: string; userIds: string[] }>;
      }
    ).resolveUserMentions;

    await expect(
      resolveMentions.call(
        service,
        transaction,
        OTHER_USER_ID,
        formatUserMentionToken(USER_ID, 'Forged Ava'),
        [USER_ID],
      ),
    ).resolves.toEqual({
      body: formatUserMentionToken(USER_ID, 'Verified Ava'),
      userIds: [USER_ID],
    });
  });

  it('caps distinct mention targets', () => {
    const ids = Array.from(
      { length: MAX_CHAT_MENTIONS + 1 },
      (_, index) =>
        `${(index + 1).toString(16).padStart(8, '0')}-2e42-4165-af0d-0f58e4e7170e`,
    );
    expect(
      parseUserMentionIds(ids.map((id) => `[[user:${id}:A]]`).join(' ')),
    ).toHaveLength(MAX_CHAT_MENTIONS + 1);
  });
});
