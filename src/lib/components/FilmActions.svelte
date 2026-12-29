<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount, untrack, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import WatchActions from './WatchActions.svelte';
	import Rating from './Rating.svelte';
	import Icon from '../ui/Icon.svelte';
	import {
		isSaving,
		know,
		markWatched,
		rate,
		react,
		setFlag,
		stateOf
	} from '../library-state.svelte';
	import { loginHref, postLibrary, type FilmState } from '../library-client';
	import type { FilmSummary } from '../types';

	// Needs JavaScript: every change is a JSON POST to /api/library. Without JS the buttons do nothing, by design,
	// because the library API is JSON-only (CSRF) and a form fallback would need its own endpoints.
	let {
		film,
		signedIn,
		initial,
		lead
	}: {
		film: Pick<FilmSummary, 'id' | 'title' | 'kind'>;
		signedIn: boolean;
		initial: FilmState;
		lead?: Snippet;
	} = $props();

	// The page's own answer until this runs in the browser, then the state every card shares.
	let mounted = $state(false);
	const now = $derived(mounted ? stateOf(film.id) : initial);
	const pending = $derived(isSaving(film.id));
	onMount(() => {
		if (!signedIn) return;
		untrack(() => know(film.id, initial));
		mounted = true;
		// Opening a film is a weak taste signal; it never blocks or reports an error.
		void postLibrary({ action: 'view', filmId: film.id }).catch(() => undefined);
	});

	/** Signed out, any of the buttons leads to signing in. */
	const mine = (act: () => unknown) =>
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path
		void (signedIn ? act() : goto(loginHref(page.url.pathname, page.url.search)));

	const reactions = [
		{ id: 'like', icon: 'thumb-up', label: 'More like this' },
		{ id: 'dislike', icon: 'thumb-down', label: 'Not for me' }
	] as const;
</script>

<div class="grid gap-3">
	<WatchActions
		watchlist={now.watchlist}
		watching={film.kind === 'show' ? !!now.watching : undefined}
		watched={now.watched && !now.watching}
		favorite={now.favorite}
		{pending}
		{lead}
		onwatchlist={(on: boolean) => mine(() => setFlag(film, 'watchlist', on, true))}
		onwatching={(on: boolean) => mine(() => setFlag(film, 'watching', on, true))}
		onwatched={() => mine(() => markWatched(film))}
		onfavorite={(on: boolean) => mine(() => setFlag(film, 'favorite', on, true))}
	/>
	<!-- Optional, and private to the viewer: these only feed "For you". -->
	{#if signedIn}
		<div class="flex flex-wrap items-center gap-2.5">
			<Rating
				value={now.rating}
				disabled={pending}
				onchange={(n: number | null) => rate(film.id, n)}
			/>
			<div class="flex flex-wrap gap-2.5" role="group" aria-label="Tune your recommendations">
				{#each reactions as r (r.id)}
					<button
						type="button"
						aria-pressed={now.reaction === r.id}
						aria-disabled={pending}
						onclick={() => react(film.id, r.id)}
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
</div>
