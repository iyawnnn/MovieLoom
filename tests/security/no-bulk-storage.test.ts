// Regression guard for the Blob incident: Hobby allows 2,000 advanced operations a month and one put() is one operation,
// so a loop of uploads exhausted it (docs/ARTWORK.md). The app and its scripts must not write to object storage at all.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const files = execSync('git ls-files src scripts package.json', { encoding: 'utf8' })
	.split('\n')
	.filter((f) => f && /\.(ts|svelte|mjs|js|json)$/.test(f));

describe('no bulk object-storage writes', () => {
	it('does not depend on or import an object-storage SDK', () => {
		const hits = files.filter((f) =>
			/@vercel\/blob|@aws-sdk\/client-s3|@cloudflare\/workers-types.*r2|from ['"]@google-cloud\/storage/.test(
				readFileSync(f, 'utf8')
			)
		);
		expect(hits).toEqual([]);
	});

	it('bounds the Trakt enrichment run by default', () => {
		const src = readFileSync('scripts/enrich/trakt.ts', 'utf8');
		expect(src).toMatch(/RUN_DEFAULT = \d+/);
		expect(src).toMatch(/RUN_CEILING = \d+/);
		expect(src).not.toMatch(/Infinity/);
	});
});
