// Guard (SAFEGUARDS section 5): film facts come from the database with provenance, never from frontend code.
// Fails if UI source contains a Wikidata QID, a local film slug, or a title from the benchmark list.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const UI_DIRS = ['src/routes', 'src/lib/components'];
const SOURCE = /\.(svelte|ts|js|css|html)$/;
const TEST_FILE = /\.(test|spec|e2e)\.[tj]s$/;

function files(dir: string): string[] {
	let entries: string[];
	try {
		entries = readdirSync(dir);
	} catch {
		return []; // the directory does not exist yet
	}
	return entries.flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return files(path);
		return SOURCE.test(name) && !TEST_FILE.test(name) ? [path] : [];
	});
}

// shortcut: titles are read with a naive split on commas (titles in the CSV contain none), upgrade if that changes
const titles = readFileSync('data/benchmark-curated.csv', 'utf8')
	.trim()
	.split(/\r?\n/)
	.slice(1)
	.map((row) => row.split(',')[0].trim())
	.filter((t) => t.length >= 5); // very short titles ("Up", "Heat") would match ordinary words

describe('no hardcoded catalog data in UI source', () => {
	const sources = UI_DIRS.flatMap(files).map((path) => ({
		path,
		text: readFileSync(path, 'utf8')
	}));

	it('has a benchmark list to compare against', () => {
		expect(titles.length).toBeGreaterThan(150);
	});

	it('contains no Wikidata QIDs or local film slugs', () => {
		const hits = sources
			.filter(({ text }) => /\bQ\d{3,}\b|['"`]ml:[a-z0-9-]+/.test(text))
			.map((s) => s.path);
		expect(hits).toEqual([]);
	});

	it('contains no benchmark film titles', () => {
		const hits = sources.flatMap(({ path, text }) =>
			titles
				.filter((t) => text.includes(t))
				// Whole words only: "Personal" is not a film.
				.filter((t) =>
					text.split(t).some((_, i, a) => i > 0 && !/\w$/.test(a[i - 1]) && !/^\w/.test(a[i]))
				)
				.map((t) => `${path}: ${t}`)
		);
		expect(hits).toEqual([]);
	});
});
