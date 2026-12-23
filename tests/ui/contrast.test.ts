// WCAG 2.2 contrast of every token pair actually used (DESIGN.md records the results). Reads tokens from app.css.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/app.css', 'utf8');
const tokens = Object.fromEntries(
	[...css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]])
);

function lum(hex: string): number {
	const [r, g, b] = [1, 3, 5].map((i) => {
		const c = parseInt(hex.slice(i, i + 2), 16) / 255;
		return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function ratio(a: string, b: string): number {
	const [hi, lo] = [lum(tokens[a]), lum(tokens[b])].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
}

const grounds = ['canvas', 'surface', 'raised'];
// [foreground, backgrounds, minimum ratio]: 4.5 for text, 3 for non-text UI parts
const pairs: [string, string[], number][] = [
	['ink', grounds, 7],
	['ink-muted', grounds, 4.5],
	['amber', grounds, 4.5],
	['amber-strong', grounds, 4.5],
	['danger', grounds, 4.5],
	['ok', grounds, 4.5],
	['amber-ink', ['amber', 'amber-strong'], 7],
	['line-strong', grounds, 3],
	['amber-strong', ['canvas'], 3]
];

describe('colour tokens', () => {
	it('parses the palette from app.css', () => {
		expect(Object.keys(tokens)).toEqual(expect.arrayContaining(['canvas', 'ink', 'amber']));
	});
	it('keeps the canvas warm-black, not pure black', () => {
		expect(tokens.canvas).not.toBe('#000000');
		expect(lum(tokens.canvas)).toBeGreaterThan(0.004);
	});
	for (const [fg, bgs, min] of pairs)
		for (const bg of bgs)
			it(`${fg} on ${bg} is at least ${min}:1`, () => {
				expect(ratio(fg, bg)).toBeGreaterThanOrEqual(min);
			});
});
