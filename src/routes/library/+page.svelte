<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { postLibrary } from '#lib/library-client.ts';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Button from '#lib/components/Button.svelte';
	import type { FilmSummary } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Row = {
		id: string;
		title_original: string;
		title_en: string | null;
		year: number | null;
		tier: 'A' | 'B' | 'C';
		mature: boolean;
		rating?: number | null;
		posterUrl: string | null;
	};
	const tabs = [
		{ id: 'watchlist', label: 'Watchlist', empty: 'Nothing on your watchlist yet.' },
		{ id: 'watched', label: 'Watched', empty: 'You have not marked any film as watched.' },
		{ id: 'favorites', label: 'Favorites', empty: 'No favorites yet.' },
		{ id: 'rated', label: 'Rated', empty: 'You have not rated any film.' }
	] as const;
	type TabId = (typeof tabs)[number]['id'];

	let tab = $state<TabId>('watchlist');
	let sort = $state<'recent' | 'title' | 'year'>('recent');

	const rows = $derived<Record<TabId, Row[]>>({
		watchlist: data.library.watchlist,
		watched: data.library.watched,
		favorites: data.library.favorites,
		rated: data.library.rated
	});
	// Rows arrive newest first, so "recent" keeps the server order.
	const shown = $derived.by(() => {
		const list = [...rows[tab]];
		if (sort === 'title') list.sort((a, b) => a.title_original.localeCompare(b.title_original));
		if (sort === 'year') list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
		return list;
	});
	const toFilm = (r: Row): FilmSummary => ({
		id: r.id,
		title: r.title_original,
		titleEn: r.title_en,
		year: r.year,
		genres: [],
		tier: r.tier,
		mature: r.mature,
		posterUrl: r.posterUrl,
		backdropUrl: null
	});
	const active = $derived(tabs.find((t) => t.id === tab)!);

	let busy = $state<string | null>(null);
	let error = $state('');
	// Server-side the userId comes from the session; the page only names the film.
	async function undo(body: Record<string, unknown>, id: string) {
		busy = id;
		error = '';
		try {
			await postLibrary(body);
			await invalidateAll();
		} catch (e) {
			error = e instanceof Error ? e.message : 'That did not save. Try again.';
		} finally {
			busy = null;
		}
	}
</script>

<svelte:head>
	<title>Your library · MovieLoom</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page-x grid gap-6 py-10">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<h1 class="title-display text-4xl">Your library</h1>
		<div class="flex items-center gap-2">
			<label for="sort" class="text-sm text-ink-muted">Sort by</label>
			<select
				id="sort"
				bind:value={sort}
				class="h-11 rounded-md border border-line-strong bg-surface px-3 text-ink"
			>
				<option value="recent">Recently added</option>
				<option value="title">Title</option>
				<option value="year">Year, newest first</option>
			</select>
		</div>
	</div>

	<div role="group" aria-label="Library sections" class="flex flex-wrap gap-2">
		{#each tabs as t (t.id)}
			<button
				type="button"
				aria-pressed={tab === t.id}
				onclick={() => (tab = t.id)}
				class="min-h-11 rounded-md border px-4 text-sm font-semibold {tab === t.id
					? 'border-accent bg-accent-deep/25 text-accent-strong'
					: 'border-line-strong bg-surface hover:bg-raised'}"
			>
				{t.label} <span class="tabular-nums">({rows[t.id].length})</span>
			</button>
		{/each}
	</div>

	{#if error}
		<p role="alert" class="text-sm text-danger">{error}</p>
	{/if}

	{#if shown.length}
		<ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
			{#each shown as r (r.id)}
				<li class="grid gap-1">
					<FilmCard film={toFilm(r)} />
					{#if tab === 'rated' && r.rating}
						<p class="text-sm text-ink-muted">Your rating: {r.rating}/10</p>
						<Button
							disabled={busy === r.id}
							onclick={() => undo({ action: 'rating', filmId: r.id, rating: null }, r.id)}
						>
							Clear rating<span class="sr-only"> for {r.title_original}</span>
						</Button>
					{:else if tab === 'watched'}
						<Button
							disabled={busy === r.id}
							onclick={() => undo({ action: 'unwatch', filmId: r.id }, r.id)}
						>
							Unmark watched<span class="sr-only"> for {r.title_original}</span>
						</Button>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<EmptyState
			title={active.empty}
			description="Open any film and use its buttons to add it here."
		>
			{#snippet actions()}
				<Button variant="primary" href="/browse">Browse films</Button>
			{/snippet}
		</EmptyState>
	{/if}
</div>
