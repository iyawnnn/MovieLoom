// Saved Ask MovieLoom chats for signed-in users. Ownership is enforced here, in every query: each statement is keyed
// by `user_id`, so another account's conversation id behaves exactly like one that does not exist.
import { and, asc, desc, eq, lt, sql } from 'drizzle-orm';
import type { FilmSummary } from '../../types';
import { filmsByIds } from '../catalog/by-ids';
import { conversationMessages, conversations } from '../db/schema';
import type { Db } from '../db/types';
import { sanitizeFilter, type Filter } from '../reco/parse';

/** A person keeps this many chats; creating one more drops the least recently used. Bounds storage per account. */
export const MAX_CONVERSATIONS = 50;
/** One chat holds this many messages (about 100 exchanges); after that the viewer starts a new one. */
export const MAX_MESSAGES = 200;
export const MESSAGES_PAGE = 40;
export const LIST_PAGE = 20;
export const MAX_TITLE = 80;
const MAX_SHOWN = 80;
/** Stored text caps: a reply is a few sentences, a question is capped by the companion itself. */
const MAX_CONTENT = 1500;
/** Turns replayed to the model, matching what the companion already accepts. */
const HISTORY_TURNS = 4;
const HISTORY_CHARS = 500;

export class NotFound extends Error {}
export class Full extends Error {}

const ID = /^c_[A-Za-z0-9]{20}$/;
export const isConversationId = (s: unknown): s is string => typeof s === 'string' && ID.test(s);
export const newConversationId = () => 'c_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);

export interface ConversationState {
	intent: Partial<Filter>;
	shown: string[];
}
export interface StoredPick {
	id: string;
	reason: string;
}
export interface MessageMeta {
	mode?: string;
	why?: string;
	hasMore?: boolean;
	hiddenMature?: number;
	notFound?: boolean;
}

const readState = (raw: unknown): ConversationState => {
	const o = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
	const shown = Array.isArray(o.shown)
		? o.shown.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{1,24}$/.test(x))
		: [];
	return { intent: sanitizeFilter(o.intent), shown: shown.slice(-MAX_SHOWN) };
};

export const titleFrom = (text: string) => {
	const t = text.replace(/\s+/g, ' ').trim();
	if (!t) return 'New chat';
	const cut = t.length > 48 ? t.slice(0, 48).replace(/\s+\S*$/, '') + '…' : t;
	return cut.charAt(0).toUpperCase() + cut.slice(1);
};

export async function listConversations(
	db: Db,
	userId: string,
	o: { before?: Date; limit?: number } = {}
) {
	const limit = Math.min(o.limit ?? LIST_PAGE, 50);
	const rows = await db
		.select({
			id: conversations.id,
			title: conversations.title,
			updatedAt: conversations.updatedAt,
			messageCount: conversations.messageCount
		})
		.from(conversations)
		.where(
			and(
				eq(conversations.userId, userId),
				o.before ? lt(conversations.updatedAt, o.before) : undefined
			)
		)
		.orderBy(desc(conversations.updatedAt), desc(conversations.id))
		.limit(limit + 1);
	const items = rows.slice(0, limit).map((r) => ({ ...r, updatedAt: r.updatedAt.toISOString() }));
	return { items, next: rows.length > limit ? items[items.length - 1].updatedAt : null };
}

export async function createConversation(db: Db, userId: string) {
	// Keep the newest MAX-1, so after the insert the person has at most MAX.
	await db.execute(sql`
		delete from conversations where user_id = ${userId} and id in (
			select id from conversations where user_id = ${userId}
			order by updated_at desc, id desc offset ${MAX_CONVERSATIONS - 1})`);
	const id = newConversationId();
	await db.insert(conversations).values({ id, userId });
	return { id, title: 'New chat' };
}

async function owned(db: Db, userId: string, id: string) {
	if (!isConversationId(id)) throw new NotFound();
	const [row] = await db
		.select()
		.from(conversations)
		.where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
	if (!row) throw new NotFound();
	return row;
}

/** What the next turn is built from. Never read from the client: a conversation id someone else owns is NotFound. */
export async function loadTurnContext(db: Db, userId: string, id: string) {
	const row = await owned(db, userId, id);
	if (row.messageCount >= MAX_MESSAGES) throw new Full();
	const recent = await db
		.select({ role: conversationMessages.role, content: conversationMessages.content })
		.from(conversationMessages)
		.where(eq(conversationMessages.conversationId, id))
		.orderBy(desc(conversationMessages.id))
		.limit(HISTORY_TURNS);
	const history = recent.reverse().map((m) => ({
		role: m.role as 'user' | 'assistant',
		content: m.content.slice(0, HISTORY_CHARS)
	}));
	return { ...readState(row.state), history, title: row.title };
}

export async function getConversation(
	db: Db,
	userId: string,
	id: string,
	o: { includeMature?: boolean; before?: number } = {}
) {
	const row = await owned(db, userId, id);
	const rows = await db
		.select()
		.from(conversationMessages)
		.where(
			and(
				eq(conversationMessages.conversationId, id),
				o.before ? lt(conversationMessages.id, o.before) : undefined
			)
		)
		.orderBy(desc(conversationMessages.id))
		.limit(MESSAGES_PAGE + 1);
	const page = rows.slice(0, MESSAGES_PAGE).reverse();
	const stored = (r: (typeof page)[number]) =>
		(Array.isArray(r.picks) ? (r.picks as StoredPick[]) : []).filter(
			(p) => typeof p?.id === 'string'
		);
	// Films come from the catalog now, so artwork and the Mature setting follow the viewer's current choice.
	const films = new Map<string, FilmSummary>(
		(
			await filmsByIds(
				db,
				[...new Set(page.flatMap((r) => stored(r).map((p) => p.id)))].slice(0, 50)
			)
		)
			.filter((f) => !f.mature || o.includeMature)
			.map((f) => [f.id, f])
	);
	return {
		id: row.id,
		title: row.title,
		updatedAt: row.updatedAt.toISOString(),
		hasEarlier: rows.length > MESSAGES_PAGE,
		messages: page.map((r) => ({
			id: r.id,
			role: r.role as 'user' | 'assistant',
			content: r.content,
			meta: r.meta as MessageMeta,
			picks: stored(r).flatMap((p) => {
				const film = films.get(p.id);
				return film ? [{ film, reason: String(p.reason ?? '').slice(0, 300) }] : [];
			})
		})),
		state: readState(row.state)
	};
}

export async function renameConversation(db: Db, userId: string, id: string, title: string) {
	await owned(db, userId, id);
	const t = title.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
	if (!t) throw new TypeError('title');
	await db
		.update(conversations)
		.set({ title: t })
		.where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
	return t;
}

export async function deleteConversation(db: Db, userId: string, id: string) {
	await owned(db, userId, id);
	await db
		.delete(conversations)
		.where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
}

/** Saves one exchange and the state the next turn starts from. The title comes from the first question: no AI call. */
export async function appendTurn(
	db: Db,
	userId: string,
	id: string,
	t: {
		question: string;
		reply: string;
		picks: StoredPick[];
		meta: MessageMeta;
		intent: Partial<Filter>;
		shown: string[];
	}
) {
	const row = await owned(db, userId, id);
	await db.insert(conversationMessages).values([
		{ conversationId: id, role: 'user', content: t.question.slice(0, MAX_CONTENT) },
		{
			conversationId: id,
			role: 'assistant',
			content: t.reply.slice(0, MAX_CONTENT),
			picks: t.picks.slice(0, 8).map((p) => ({ id: p.id, reason: p.reason.slice(0, 300) })),
			meta: t.meta
		}
	]);
	const title = row.title === 'New chat' ? titleFrom(t.question) : row.title;
	await db
		.update(conversations)
		.set({
			title,
			state: { intent: sanitizeFilter(t.intent), shown: t.shown.slice(-MAX_SHOWN) },
			messageCount: row.messageCount + 2,
			updatedAt: new Date()
		})
		.where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
	return { id, title };
}

/** Everything a person has said to the companion, for the account export. */
export async function exportConversations(db: Db, userId: string) {
	const convs = await db.select().from(conversations).where(eq(conversations.userId, userId));
	const msgs = convs.length
		? await db
				.select({
					conversationId: conversationMessages.conversationId,
					role: conversationMessages.role,
					content: conversationMessages.content,
					picks: conversationMessages.picks,
					createdAt: conversationMessages.createdAt
				})
				.from(conversationMessages)
				.innerJoin(conversations, eq(conversations.id, conversationMessages.conversationId))
				.where(eq(conversations.userId, userId))
				.orderBy(asc(conversationMessages.id))
		: [];
	return JSON.parse(
		JSON.stringify({
			conversations: convs.map((c) => ({
				id: c.id,
				title: c.title,
				createdAt: c.createdAt,
				updatedAt: c.updatedAt
			})),
			messages: msgs
		})
	) as { conversations: Record<string, unknown>[]; messages: Record<string, unknown>[] };
}
