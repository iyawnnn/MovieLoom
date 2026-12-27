// The quick view is mounted once in the root layout; anything can open it with a film id.
// Opener focus is remembered here so the dialog can hand focus back on close.
import { viewerReason } from './reason';

interface QuickViewState {
	filmId: string | null;
	reason: string | null;
	/** Start the trailer as soon as the film has loaded (the viewer pressed "Watch trailer"). */
	trailer: boolean;
	opener: HTMLElement | null;
}

export const quickView: QuickViewState = $state({
	filmId: null,
	reason: null,
	trailer: false,
	opener: null
});

export function openQuickView(filmId: string, opts: { reason?: string; trailer?: boolean } = {}) {
	const a = document.activeElement;
	quickView.opener = a instanceof HTMLElement && a !== document.body ? a : null;
	quickView.reason = viewerReason(opts.reason).slice(0, 300) || null;
	quickView.trailer = opts.trailer ?? false;
	quickView.filmId = filmId;
}

export function closeQuickView() {
	quickView.filmId = null;
}

/** For a link around a film: a plain primary-button click opens the quick view, any modifier keeps the normal navigation. */
export function quickViewClick(e: MouseEvent, filmId: string, opts: { reason?: string } = {}) {
	if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
		return;
	e.preventDefault();
	openQuickView(filmId, opts);
}
