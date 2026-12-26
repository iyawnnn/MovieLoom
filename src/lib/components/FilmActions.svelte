<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import WatchActions from './WatchActions.svelte';
	import Rating from './Rating.svelte';
	import UndoToast from './UndoToast.svelte';
	import Button from './Button.svelte';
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
		signedIn,
		initial,
		compact = false,
		lead
	}: {
		filmId: string;
		signedIn: boolean;
		initial: FilmState;
		compact?: boolean;
		lead?: Snippet;
	} = $props();

	let film = $state<FilmState>({ ...untrack(() => initial) });
	let pending = $state(false);
	let message = $state('');
	let undo = $state<{ eventId: number; restoreWatchlist: boolean } | null>(null);
	let lastEvent: number | null = null;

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

	async function toggle(action: 'watchlist' | 'favorite', on: boolean) {
		if (!signedIn) return needLogin();
		await run({ action, on }, { action, on });
	}

	async function watched(next: boolean) {
		if (!signedIn) return needLogin();
		if (!next) {
			if (lastEvent === null) {
				message = 'Already in your watched history.';
				return;
			}
			return doUndo(lastEvent, false);
		}
		const restoreWatchlist = film.watchlist;
		const res = await run({ action: 'watched' }, { action: 'watched' });
		if (res && typeof res.eventId === 'number') {
			lastEvent = res.eventId;
			undo = { eventId: res.eventId, restoreWatchlist };
		}
	}

	async function doUndo(eventId: number, restoreWatchlist: boolean) {
		undo = null;
		const res = await run(
			{ action: 'undo-watched', restoreWatchlist },
			{ action: 'undo-watched', eventId, restoreWatchlist }
		);
		if (res?.ok) lastEvent = null;
		else if (res) message = 'Could not undo. It may already be removed.';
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

	async function rate(rating: number | null) {
		if (!signedIn) return needLogin();
		await run({ action: 'rating', rating }, { action: 'rating', rating });
	}
</script>

<div class="grid gap-2.5">
	<WatchActions
		watchlist={film.watchlist}
		watched={film.watched}
		favorite={film.favorite}
		{pending}
		{compact}
		{lead}
		onwatchlist={(on: boolean) => toggle('watchlist', on)}
		onwatched={watched}
		onfavorite={(on: boolean) => toggle('favorite', on)}
	/>
	<!-- A personal rating is optional and only feeds "For you": it stays out of the way until asked for (and open when one exists). -->
	{#if signedIn}
		<details class="text-sm" open={film.rating !== null}>
			<summary
				class="inline-flex min-h-11 cursor-pointer items-center text-ink-muted hover:text-ink"
			>
				{film.rating !== null ? 'Your rating' : 'Add your own rating (optional)'}
			</summary>
			<div class="flex flex-wrap items-center gap-x-4 gap-y-2 pb-2">
				<Rating value={film.rating} onchange={rate} />
				{#if film.rating !== null}
					<Button variant="ghost" disabled={pending} onclick={() => rate(null)}>
						Clear rating
					</Button>
				{/if}
			</div>
		</details>
	{/if}
	{#if signedIn}
		<div
			class="flex flex-wrap items-center gap-2"
			role="group"
			aria-label="Tune your recommendations"
		>
			<Button
				variant="ghost"
				class="aria-pressed:bg-ink aria-pressed:text-canvas"
				aria-pressed={film.reaction === 'like'}
				disabled={pending}
				onclick={() => react('like')}
			>
				More like this
			</Button>
			<Button
				variant="ghost"
				class="aria-pressed:bg-ink aria-pressed:text-canvas"
				aria-pressed={film.reaction === 'dislike'}
				disabled={pending}
				onclick={() => react('dislike')}
			>
				Not for me
			</Button>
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
{#if undo}
	<UndoToast
		message="Marked as watched and removed from your watchlist."
		onaction={() => doUndo(undo!.eventId, undo!.restoreWatchlist)}
		ondismiss={() => (undo = null)}
	/>
{/if}
