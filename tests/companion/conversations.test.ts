// Saved chats: ownership is enforced by the store itself, storage is bounded, and a person's chats leave with them.
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import {
	appendTurn,
	createConversation,
	deleteConversation,
	exportConversations,
	Full,
	getConversation,
	listConversations,
	loadTurnContext,
	MAX_CONVERSATIONS,
	MAX_MESSAGES,
	NotFound,
	renameConversation,
	titleFrom
} from '../../src/lib/server/companion/conversations';
import { conversationMessages, conversations, user } from '../../src/lib/server/db/schema';
import { deleteAccount, exportUser } from '../../src/lib/server/library';
import { testDb } from '../helpers/db';
import { addFilm } from '../catalog/seed';

const { db, close } = await testDb();
afterAll(close);
for (const id of ['A', 'B']) await db.insert(user).values({ id, name: id, email: `${id}@x.test` });
await addFilm(db, 'F1', { titleOriginal: 'Plain Film' });
await addFilm(db, 'F2', { titleOriginal: 'Mature Film', mature: true });

const turn = (q: string, ids: string[] = ['F1']) => ({
	question: q,
	reply: 'Here you go.',
	picks: ids.map((id) => ({ id, reason: 'fits' })),
	meta: { mode: 'ai' },
	intent: { genres: ['horror'], excludeGenres: ['supernatural'] },
	shown: ids
});

describe('saved chats', () => {
	it('stores a turn, titles the chat from the first question and resumes with the same state', async () => {
		const { id } = await createConversation(db, 'A');
		const saved = await appendTurn(
			db,
			'A',
			id,
			turn('horror movies without ghosts or demons please')
		);
		expect(saved.title).toBe('Horror movies without ghosts or demons please');
		await appendTurn(db, 'A', id, turn('more', ['F1']));
		const c = await getConversation(db, 'A', id);
		expect(c.title).toBe(saved.title); // only the first question names it
		expect(c.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
		expect(c.messages[1].picks[0]).toMatchObject({ film: { id: 'F1' }, reason: 'fits' });
		const ctx = await loadTurnContext(db, 'A', id);
		expect(ctx.intent).toEqual({ genres: ['horror'], excludeGenres: ['supernatural'] });
		expect(ctx.history.at(-1)).toEqual({ role: 'assistant', content: 'Here you go.' });
	});

	it("never exposes or changes another account's chat: it is simply not found", async () => {
		const { id } = await createConversation(db, 'A');
		await appendTurn(db, 'A', id, turn('private question'));
		await expect(getConversation(db, 'B', id)).rejects.toBeInstanceOf(NotFound);
		await expect(loadTurnContext(db, 'B', id)).rejects.toBeInstanceOf(NotFound);
		await expect(renameConversation(db, 'B', id, 'mine now')).rejects.toBeInstanceOf(NotFound);
		await expect(deleteConversation(db, 'B', id)).rejects.toBeInstanceOf(NotFound);
		await expect(appendTurn(db, 'B', id, turn('injected'))).rejects.toBeInstanceOf(NotFound);
		expect((await listConversations(db, 'B')).items.some((c) => c.id === id)).toBe(false);
		expect((await getConversation(db, 'A', id)).messages).toHaveLength(2);
		await expect(
			getConversation(db, 'A', "c_x'; drop table conversations;--")
		).rejects.toBeInstanceOf(NotFound);
	});

	it('renames and deletes, with the messages going too', async () => {
		const { id } = await createConversation(db, 'A');
		await appendTurn(db, 'A', id, turn('q'));
		expect(await renameConversation(db, 'A', id, '  Scary   picks  ')).toBe('Scary picks');
		await expect(renameConversation(db, 'A', id, '   ')).rejects.toThrow();
		await deleteConversation(db, 'A', id);
		expect(
			await db
				.select()
				.from(conversationMessages)
				.where(eq(conversationMessages.conversationId, id))
		).toEqual([]);
	});

	it('pages the list and the messages', async () => {
		for (let i = 0; i < 3; i++) await createConversation(db, 'A');
		const first = await listConversations(db, 'A', { limit: 2 });
		expect(first.items).toHaveLength(2);
		expect(first.next).not.toBeNull();
		const rest = await listConversations(db, 'A', { limit: 50, before: new Date(first.next!) });
		expect(rest.items.every((c) => c.updatedAt < first.next!)).toBe(true);
		const { id } = await createConversation(db, 'B');
		for (let i = 0; i < 25; i++) await appendTurn(db, 'B', id, turn(`question ${i}`));
		const page = await getConversation(db, 'B', id);
		expect(page.messages).toHaveLength(40);
		expect(page.hasEarlier).toBe(true);
		const older = await getConversation(db, 'B', id, { before: page.messages[0].id });
		expect(older.messages).toHaveLength(10);
		expect(older.hasEarlier).toBe(false);
	});

	it('keeps at most 50 chats per person, dropping the least recently used', async () => {
		for (let i = 0; i < MAX_CONVERSATIONS + 5; i++) await createConversation(db, 'A');
		const n = await db.select().from(conversations).where(eq(conversations.userId, 'A'));
		expect(n.length).toBeLessThanOrEqual(MAX_CONVERSATIONS);
	});

	it('stops a chat at its message limit', async () => {
		const { id } = await createConversation(db, 'A');
		await db
			.update(conversations)
			.set({ messageCount: MAX_MESSAGES })
			.where(eq(conversations.id, id));
		await expect(loadTurnContext(db, 'A', id)).rejects.toBeInstanceOf(Full);
	});

	it('applies the Mature setting and the catalog when a chat is read, not when it was written', async () => {
		const { id } = await createConversation(db, 'A');
		await appendTurn(db, 'A', id, turn('q', ['F1', 'F2', 'GONE']));
		const hidden = await getConversation(db, 'A', id);
		expect(hidden.messages[1].picks.map((p) => p.film.id)).toEqual(['F1']);
		const shown = await getConversation(db, 'A', id, { includeMature: true });
		expect(shown.messages[1].picks.map((p) => p.film.id)).toEqual(['F1', 'F2']);
	});

	it('is part of the account export and gone with the account', async () => {
		const { id } = await createConversation(db, 'B');
		await appendTurn(db, 'B', id, turn('export me'));
		expect(
			(await exportConversations(db, 'B')).messages.some((m) => m.content === 'export me')
		).toBe(true);
		const all = await exportUser(db, 'B');
		expect(all.conversations.length).toBeGreaterThan(0);
		await deleteAccount(db, 'B');
		expect(await db.select().from(conversations).where(eq(conversations.userId, 'B'))).toEqual([]);
		expect(
			await db
				.select()
				.from(conversationMessages)
				.where(eq(conversationMessages.conversationId, id))
		).toEqual([]);
	});

	it('makes short, tidy titles', () => {
		expect(titleFrom('  hello   there ')).toBe('Hello there');
		expect(titleFrom('')).toBe('New chat');
		expect(titleFrom('x'.repeat(200)).length).toBeLessThanOrEqual(49);
	});
});
