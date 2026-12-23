import { afterAll, expect, it } from 'vitest';
import { films } from '../../src/lib/server/db/schema';
import { testDb } from './db';

const { db, close } = await testDb();
afterAll(close);

it('gives a migrated database that satisfies the shared Db type', async () => {
	await db.insert(films).values({ id: 'Q1', titleOriginal: 'T' });
	expect(await db.select().from(films)).toHaveLength(1);
});
