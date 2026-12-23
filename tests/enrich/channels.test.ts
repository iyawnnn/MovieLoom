import { afterAll, expect, it } from 'vitest';
import * as s from '../../src/lib/server/db/schema';
import { importChannels, parseChannelsCsv } from '../../src/lib/server/enrich/channels';
import { testDb } from '../helpers/db';

const { db, close } = await testDb();
afterAll(close);
const ID = 'UC1D36wr10qyCfisHulZ5G8Q';

it('parses quoted fields and rejects bad ids and classes', () => {
	const { rows, rejected } = parseChannelsCsv(
		[
			'channel_id,name,kind,class,evidence',
			`${ID},"Star, Cinema",studio,official,"@star, 12M subs"`,
			'nope,X,studio,official,e',
			`${ID.replace('1D', '2D')},Y,studio,trusted,e`
		].join('\n')
	);
	expect(rows).toEqual([
		{
			channelId: ID,
			name: 'Star, Cinema',
			kind: 'studio',
			class: 'official',
			evidence: '@star, 12M subs'
		}
	]);
	expect(rejected.map((r) => r.line)).toEqual([3, 4]);
});

it('upserts channels and re-import changes the class', async () => {
	const row = {
		channelId: ID,
		name: 'A',
		kind: 'studio',
		class: 'official' as const,
		evidence: 'e'
	};
	await importChannels(db, [row]);
	await importChannels(db, [{ ...row, class: 'not_official' }]);
	expect(await db.select().from(s.channels)).toMatchObject([
		{ channelId: ID, class: 'not_official' }
	]);
});
