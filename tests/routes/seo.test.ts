import { describe, expect, it } from 'vitest';
import { cacheControl, clip, jsonLd, ROBOTS } from '../../src/lib/seo';

describe('seo helpers', () => {
	it('keeps the site out of search engines until launch', () => {
		expect(ROBOTS).toBe('noindex');
	});
	it('only lets the shared cache keep anonymous pages', () => {
		expect(cacheControl({ private: false })).toMatch(/^public, s-maxage=/);
		expect(cacheControl({ private: true })).toBe('private, no-store');
		expect(cacheControl({ private: true, long: true })).toBe('private, no-store');
		expect(cacheControl({ private: false, long: true })).toMatch(
			/^public, max-age=300, s-maxage=3600/
		);
	});
	it('escapes < in JSON-LD so a title cannot close the script tag', () => {
		expect(jsonLd({ name: '</script><b>' })).not.toContain('<');
	});
	it('clips long text on a word boundary', () => {
		expect(clip('one two three four', 10)).toBe('one two…');
		expect(clip('short', 10)).toBe('short');
	});
});
