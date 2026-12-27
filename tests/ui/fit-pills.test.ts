import { expect, it } from 'vitest';
import { fitPills } from '../../src/lib/fit-pills';

const row = [100, 100, 100, 100, 100];

it('shows every pill when they fit exactly, with no More button', () => {
	expect(fitPills(row, 0, 540, 80, 10)).toEqual([0, 1, 2, 3, 4]);
});
it('fills from the start and leaves room for More', () => {
	expect(fitPills(row, 0, 539, 80, 10)).toEqual([0, 1, 2, 3]);
	expect(fitPills(row, 0, 519, 80, 10)).toEqual([0, 1, 2]);
});
it('keeps the current pill in its place, however late it comes', () => {
	expect(fitPills(row, 4, 519, 80, 10)).toEqual([0, 1, 4]);
	expect(fitPills(row, 3, 150, 80, 10)).toEqual([3]);
});
