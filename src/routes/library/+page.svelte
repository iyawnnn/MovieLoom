<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { postLibrary } from '#lib/library-client.ts';
	import Ambient from '#lib/components/Ambient.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Button from '#lib/components/Button.svelte';
	import Rating from '#lib/components/Rating.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import type { IconName } from '#lib/ui/icons.ts';
	import type { FilmSummary } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Row = {
		id: string;
		title: string;
		title_original: string | null;
		year: number | null;
		tier: 'A' | 'B' | 'C';
		mature: boolean;
		rating?: number | null;
		posterUrl: string | null;
	};
	// `off` and `body`: how a film leaves the list, as a button on its poster. Ratings have their own control.
	const tabs: {
		id: 'watchlist' | 'watched' | 'favorites' | 'rated';
		label: string;
		empty: string;
		icon: IconName;
		off?: string;
		body?: Record<string, unknown>;
	}[] = [
		{
			id: 'watchlist',
			label: 'Watchlist',
			empty: 'Nothing on your watchlist yet.',
			icon: 'bookmark',
			off: 'Remove from watchlist',
			body: { action: 'watchlist', on: false }
		},
		{
			id: 'watched',
			label: 'Watched',
			empty: 'You have not marked any film as watched.',
			icon: 'check',
			off: 'Unmark watched',
			body: { action: 'unwatch' }
		},
		{
			id: 'favorites',
			label: 'Favorites',
			empty: 'No favorites yet.',
			icon: 'heart',
			off: 'Remove from favorites',
			body: { action: 'favorite', on: false }
		},
		{ id: 'rated', label: 'Rated', empty: 'You have not rated any film.', icon: 'star' }
	];
	type TabId = (typeof tabs)[number]['id'];

	// The section and order are in the address: the account page links to one, and Back finds them again.
	let tab = $state<TabId>(
		tabs.find((t) => t.id === page.url.searchParams.get('tab'))?.id ?? 'watchlist'
	);
	const SORTS = ['recent', 'title', 'year'] as const;
	let sort = $state<(typeof SORTS)[number]>(
		SORTS.find((s) => s === page.url.searchParams.get('sort')) ?? 'recent'
	);
	const remember = () =>
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
		void goto(`/library?tab=${tab}&sort=${sort}`, { replace: true, reset: false });

	const rows = $derived<Record<TabId, Row[]>>({
		watchlist: data.library.watchlist,
		watched: data.library.watched,
		favorites: data.library.favorites,
		rated: data.library.rated
	});
	// Rows arrive newest first, so "recent" keeps the server order.
	const shown = $derived.by(() => {
		const list = [...rows[tab]];
		if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
		if (sort === 'year') list.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
		return list;
	});
	const toFilm = (r: Row): FilmSummary => ({
		id: r.id,
		title: r.title,
		titleOriginal: r.title_original,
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

<Ambient src={shown[0]?.posterUrl} />

<div class="page-x grid gap-6 py-6 md:py-8">
	<div class="flex flex-wrap items-end justify-between gap-4">
		<h1 class="text-3xl">Your library</h1>
		<div class="flex items-center gap-2">
			<label for="sort" class="text-sm text-ink-muted">Sort by</label>
			<select id="sort" bind:value={sort} onchange={remember} class="select">
				<option value="recent">Recently added</option>
				<option value="title">Title</option>
				<option value="year">Year, newest first</option>
			</select>
		</div>
	</div>

	<div
		role="group"
		aria-label="Library sections"
		class="flex w-fit flex-wrap gap-0.5 rounded-[1.6rem] bg-ink/8 p-1"
	>
		{#each tabs as t (t.id)}
			<button
				type="button"
				aria-pressed={tab === t.id}
				onclick={() => {
					tab = t.id;
					remember();
				}}
				class="min-h-11 rounded-full px-4 text-sm font-semibold {tab === t.id
					? 'bg-ink text-canvas'
					: 'text-ink-soft hover:bg-ink/10'}"
			>
				{t.label} <span class="tabular-nums">({rows[t.id].length})</span>
			</button>
		{/each}
	</div>

	{#if error}
		<p role="alert" class="text-sm text-danger">{error}</p>
	{/if}

	{#if shown.length}
		<ul
			class="grid grid-cols-2 gap-x-3.5 gap-y-6 min-[26rem]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8"
		>
			{#each shown as r (r.id)}
				<li class="grid content-start gap-2">
					<div class="relative">
						<FilmCard film={toFilm(r)} sizes="(min-width: 1024px) 15vw, 38vw" />
						{#if active.off}
							<!-- Lit because the film is in this list; pressing it takes the film out. -->
							<button
								type="button"
								data-on
								title={active.off}
								disabled={busy === r.id}
								onclick={() => undo({ ...active.body, filmId: r.id }, r.id)}
								class="toggle absolute top-1.5 right-1.5 size-11"
							>
								<Icon name={active.icon} size={19} filled />
								<span class="sr-only">{active.off} for {r.title}</span>
							</button>
						{/if}
					</div>
					{#if tab === 'rated' && r.rating}
						<Rating
							value={r.rating}
							film={r.title}
							disabled={busy === r.id}
							onchange={(rating) => undo({ action: 'rating', filmId: r.id, rating }, r.id)}
						/>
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
