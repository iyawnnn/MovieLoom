import { describe, expect, it } from 'vitest';
import { genreLabel } from '../src/lib/genres';

describe('genre display labels', () => {
	it.each([
		['drama film', 'Drama'],
		['science fiction film', 'Science fiction'],
		['romantic comedy film', 'Romantic comedy'],
		['film noir', 'Film noir'],
		['horror', 'Horror'],
		['film', 'Film']
	])('%s -> %s', (raw, label) => expect(genreLabel(raw)).toBe(label));
});
