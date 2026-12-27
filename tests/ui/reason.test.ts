import { expect, it } from 'vitest';
import { viewerReason } from '../../src/lib/reason';

it('keeps what helps a viewer and drops how it was found', () => {
	expect(viewerReason('Tagged with a plot twist or twist ending on TMDB')).toBe('');
	expect(viewerReason('Like Heat: crime. Tagged time travel or time loop on TMDB')).toBe(
		'Like Heat: crime'
	);
	expect(viewerReason('Because you like drama')).toBe('Because you like drama');
	expect(viewerReason('Like Dr. Who')).toBe('Like Dr. Who');
	expect(viewerReason('Matches your taste')).toBe('');
	expect(viewerReason(undefined)).toBe('');
});
