<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import WatchActions from './WatchActions.svelte';
	import Rating from './Rating.svelte';
	import UndoToast from './UndoToast.svelte';
	import Icon from '../ui/Icon.svelte';
	import { watchedHere } from '../watched';
	import {
		applyOptimistic,
		loginHref,
		postLibrary,
		type FilmState,
		type OptimisticAction
	} from '../library-client';

	// Needs JavaScript: every change is a JSON POST to /api/library. Without JS the buttons do nothing, by design,
	// because the library API is JSON-only (CSRF) and a form fallback would need its own endpoints.
	let {
		filmId,
		show = false,
		signedIn,
		initial,
		lead
	}: {
		filmId: string;
		show?: boolean;
		signedIn: boolean;
		initial: FilmState;
		lead?: Snippet;
	} = $props();

	let film = $state<FilmState>({ ...untrack(() => initial) });
	let pending = $state(false);
	let message = $state('');
	let undo = $state<{ eventId: number; was: FilmState } | null>(null);
	let last: { eventId: number; was: FilmState } | null = null;

	// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path
	const needLogin = () => goto(loginHref(page.url.pathname, page.url.search));

	/** Apply at once, call the server, and put the previous state back (with a spoken message) if it fails. */
	async function run(a: OptimisticAction, body: Record<string, unknown>) {
		const before = film;
		film = applyOptimistic(film, a);
		message = '';
		pending = true;
		try {
			return await postLibrary({ ...body, filmId });
		} catch (e) {
			film = before;
			message = e instanceof Error ? e.message : 'That did not save. Try again.';
			return null;
		} finally {
			pending = false;
		}
	}

	async function toggle(action: 'watchlist' | 'watching' | 'favorite', on: boolean) {
		if (!signedIn) return needLogin();
		await run({ action, on }, { action, on });
	}

	async function watched(next: boolean) {
		if (!signedIn) return needLogin();
		if (!next) {
			if (!last) {
				message = 'Already in your watched history.';
				return;
			}
			// Taking it off later is not an undo: it does not put the show or film back on a list.
			return doUndo(last.eventId, { ...last.was, watchlist: false, watching: false });
		}
		const was = film;
		const res = await run({ action: 'watched' }, { action: 'watched' });
		if (res && typeof res.eventId === 'number') {
			last = undo = { eventId: res.eventId, was };
			watchedHere.set(filmId, true);
		}
	}

	async function doUndo(eventId: number, was: FilmState) {
		undo = null;
		const restore = { restoreWatchlist: was.watchlist, restoreWatching: !!was.watching };
		const res = await run(
			{ action: 'undo-watched', ...restore, stillWatched: was.watched },
			{ action: 'undo-watched', eventId, ...restore }
		);
		if (res?.ok) {
			last = null;
			watchedHere.set(filmId, was.watched);
		} else if (res) message = 'Could not undo. It may already be removed.';
	}

	// Opening a film is a weak taste signal; it never blocks or reports an error.
	onMount(() => {
		if (signedIn) void postLibrary({ action: 'view', filmId }).catch(() => undefined);
	});

	async function react(next: 'like' | 'dislike') {
		if (!signedIn) return needLogin();
		const reaction = film.reaction === next ? null : next;
		await run({ action: 'reaction', reaction }, { action: 'reaction', reaction });
	}

	const reactions = [
		{ id: 'like', icon: 'thumb-up', label: 'More like this' },
		{ id: 'dislike', icon: 'thumb-down', label: 'Not for me' }
	] as const;

	async function rate(rating: number | null) {
		if (!signedIn) return needLogin();
		await run({ action: 'rating', rating }, { action: 'rating', rating });
	}
</script>

<div class="grid gap-3">
	<WatchActions
		watchlist={film.watchlist}
		watching={show ? !!film.watching : undefined}
		watched={film.watched && !film.watching}
		favorite={film.favorite}
		{pending}
		{lead}
		onwatchlist={(on: boolean) => toggle('watchlist', on)}
		onwatching={(on: boolean) => toggle('watching', on)}
		onwatched={watched}
		onfavorite={(on: boolean) => toggle('favorite', on)}
	/>
	<!-- Optional, and private to the viewer: these only feed "For you". -->
	{#if signedIn}
		<div class="flex flex-wrap items-center gap-2.5">
			<Rating value={film.rating} disabled={pending} onchange={rate} />
			<div class="flex flex-wrap gap-2.5" role="group" aria-label="Tune your recommendations">
				{#each reactions as r (r.id)}
					<button
						type="button"
						aria-pressed={film.reaction === r.id}
						aria-disabled={pending}
						onclick={() => !pending && react(r.id)}
						class="toggle min-h-11 gap-2 px-4.5 text-sm font-semibold"
					>
						<Icon name={r.icon} size={17} />
						{r.label}
					</button>
				{/each}
			</div>
		</div>
	{/if}
	{#if !signedIn}
		<p class="text-sm text-ink-muted">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path -->
			<a
				href={loginHref(page.url.pathname, page.url.search)}
				class="inline-flex min-h-11 items-center"
			>
				Sign in
			</a> to keep a watchlist and history.
		</p>
	{/if}
	<!-- Always in the DOM so screen readers announce changes. -->
	<p role="alert" class="text-sm font-semibold text-danger empty:hidden">{message}</p>
</div>
<div role="status">
	{#if undo}
		<UndoToast
			message="Marked as watched"
			detail={undo.was.watchlist
				? 'Removed from your watchlist'
				: undo.was.watching
					? 'No longer under Watching'
					: undefined}
			onaction={() => undo && doUndo(undo.eventId, undo.was)}
			ondismiss={() => (undo = null)}
		/>
	{/if}
</div>
