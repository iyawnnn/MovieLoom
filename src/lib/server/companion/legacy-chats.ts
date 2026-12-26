// Chats are no longer stored: a conversation lives in the visitor's tab only (src/lib/chat-session.ts). Chats saved before that
// change still sit in `conversations` / `conversation_messages`; this is the one read left, so an account export includes them.
// Nothing here writes. The tables are kept until the owner approves a cleanup (docs/PERSONALIZATION.md).
import { asc, eq } from 'drizzle-orm';
import { conversationMessages, conversations } from '../db/schema';
import type { Db } from '../db/types';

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
