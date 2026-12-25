import type { Attachment } from 'svelte/attachments';

/**
 * Run `fn` when an <img> fails, including a failure that happened before hydration (its event is gone by then).
 * Used instead of an `onerror` attribute: server-rendered inline handlers are blocked by the CSP (no script-src-attr).
 */
export const onImageError =
	(fn: () => void): Attachment<HTMLImageElement> =>
	(img) => {
		if (img.complete && img.naturalWidth === 0) fn();
		img.addEventListener('error', fn);
		return () => img.removeEventListener('error', fn);
	};
