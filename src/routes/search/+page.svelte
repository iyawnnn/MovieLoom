<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import Ambient from '#lib/components/Ambient.svelte';
	import SearchBox from '#lib/components/SearchBox.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import LookupOffer from '#lib/components/LookupOffer.svelte';
	import { genreLabel } from '#lib/genres.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const nothing = $derived(
		data.films.length === 0 &&
			data.series.length === 0 &&
			data.franchises.length === 0 &&
			data.people.length === 0
	);
	const filtering = $derived(data.decade !== undefined || !!data.genre);
	const SORT_LABEL = { relevance: 'Best match', newest: 'Newest', oldest: 'Oldest' } as const;

	// Every control is a link to the same search with one parameter changed, so filters work without JavaScript, are
	// shareable, and always restart at page one. The server applies them to the whole result set before cutting a page.
	function link(patch: Record<string, string | number | null>) {
		const u = new SvelteURLSearchParams();
		u.set('q', data.q);
		const next: Record<string, string | number | null | undefined> = {
			decade: data.decade,
			genre: data.genre,
			sort: data.sort === 'relevance' ? null : data.sort,
			page: null,
			...patch
		};
		for (const [k, v] of Object.entries(next))
			if (v !== null && v !== undefined) u.set(k, String(v));
		return `/search?${u}`;
	}

	const chip =
		'inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-ink no-underline transition-colors duration-(--duration-fast) bg-ink/8 hover:bg-ink/15 aria-[current=true]:bg-ink aria-[current=true]:text-canvas';
	const rowLink =
		'inline-flex min-h-11 items-center gap-2 rounded-full bg-ink/8 px-4 py-2 no-underline hover:bg-ink/15';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title={data.q ? `Search: ${data.q}` : 'Search'}
	description="Search MovieLoom by title, original title, director, cast or franchise."
	url={page.url.origin + '/search'}
/>

<Ambient src={data.films[0]?.backdropUrl ?? data.films[0]?.posterUrl} />

<div class="page-x py-6 md:py-8">
	<div class="relative z-20 mb-7 max-w-2xl"><SearchBox query={data.q} /></div>
	<h1 class="text-3xl [overflow-wrap:anywhere]">
		{data.q ? `Results for “${data.q}”` : 'Search'}
	</h1>

	<div class="mt-5">
		{#if data.failed}
			<ErrorState
				title="Search is unavailable"
				description="Something went wrong on our side. Try again in a moment."
			>
				{#snippet actions()}<Button href="/search?q={encodeURIComponent(data.q)}" variant="primary">
						Try again
					</Button>{/snippet}
			</ErrorState>
		{:else if data.q.length < 2}
			<EmptyState
				title="Search by title, director or cast"
				description="Enter a film or series title, director, or cast member."
			>
				{#snippet actions()}<Button href="/browse">Browse instead</Button>{/snippet}
			</EmptyState>
		{:else if nothing && !filtering}
			<EmptyState
				title="Nothing in the catalog matches that"
				description="Check the spelling, try the original title, or describe what you want to Ask MovieLoom."
			>
				{#snippet actions()}
					<Button href="/ask" variant="primary">Ask MovieLoom</Button>
					<Button href="/browse">Browse the catalog</Button>
				{/snippet}
			</EmptyState>
			<LookupOffer title={data.q} />
		{:else}
			{#if data.franchises.length || data.series.length}
				<section aria-labelledby="search-collections" class="mb-6">
					<h2 id="search-collections" class="mb-2 text-xl">Franchises and series</h2>
					<ul class="flex flex-wrap gap-2">
						{#each data.franchises as f (f.slug)}
							<li>
								<a href="/franchises/{encodeURIComponent(f.slug)}" class={rowLink}>
									<span class="text-sm font-bold">{f.name}</span>
									<span class="text-xs text-ink-muted">
										{f.kind === 'universe' ? 'Universe, ' : ''}{f.films}
										{f.films === 1 ? 'film' : 'films'}
									</span>
								</a>
							</li>
						{/each}
						{#each data.series as s (s.id)}
							<li>
								<a href="/series/{encodeURIComponent(s.id)}" class={rowLink}>
									<span class="text-sm font-bold">{s.name}</span>
									<span class="text-xs text-ink-muted">Series, {s.films} films</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if data.people.length}
				<section aria-labelledby="search-people" class="mb-6">
					<h2 id="search-people" class="mb-2 text-xl">People</h2>
					<ul class="flex flex-wrap gap-2">
						{#each data.people as person (person.id)}
							<li>
								<a href="/search?q={encodeURIComponent(person.name)}" class={rowLink}>
									<span class="text-sm font-bold">{person.name}</span>
									<span class="text-xs text-ink-muted">
										{person.films}
										{person.films === 1 ? 'film' : 'films'}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<section aria-labelledby="search-films" data-sveltekit-reset="false">
				<h2 id="search-films" class="text-xl">Films</h2>
				{#if data.facets.decades.length > 1 || data.facets.genres.length > 1 || filtering}
					<div class="mt-3 grid gap-2">
						{#if data.facets.decades.length > 0}
							<p class="mt-1 text-xs font-bold text-ink-muted" aria-hidden="true">Decade</p>
							<nav aria-label="Decade" class="scroller flex gap-1.5">
								{#each data.facets.decades as d (d.value)}
									<a
										href={link({ decade: data.decade === Number(d.value) ? null : d.value })}
										aria-current={data.decade === Number(d.value) ? 'true' : undefined}
										class={chip}
									>
										{d.value}s <span class="font-medium tabular-nums opacity-70">{d.count}</span>
									</a>
								{/each}
							</nav>
						{/if}
						{#if data.facets.genres.length > 0}
							<p class="mt-1 text-xs font-bold text-ink-muted" aria-hidden="true">Genre</p>
							<nav aria-label="Genre" class="scroller flex gap-1.5">
								{#each data.facets.genres as g (g.value)}
									<a
										href={link({ genre: data.genre === g.value ? null : g.value })}
										aria-current={data.genre === g.value ? 'true' : undefined}
										class={chip}
									>
										{genreLabel(g.value)}
										<span class="font-medium tabular-nums opacity-70">{g.count}</span>
									</a>
								{/each}
							</nav>
						{/if}
						<p class="mt-1 text-xs font-bold text-ink-muted" aria-hidden="true">Sort by</p>
						<div class="flex flex-wrap items-center gap-x-4 gap-y-1">
							<nav aria-label="Sort" class="flex w-fit gap-0.5 rounded-full bg-ink/8 p-1">
								{#each ['relevance', 'newest', 'oldest'] as const as s (s)}
									<a
										href={link({ sort: s === 'relevance' ? null : s })}
										aria-current={data.sort === s ? 'true' : undefined}
										class="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-ink-soft no-underline hover:bg-ink/10 aria-[current=true]:bg-ink aria-[current=true]:text-canvas"
									>
										{SORT_LABEL[s]}
									</a>
								{/each}
							</nav>
							{#if filtering}
								<a
									href={link({ decade: null, genre: null })}
									class="inline-flex min-h-11 items-center text-sm font-semibold underline"
								>
									Clear filters
								</a>
							{/if}
						</div>
					</div>
				{/if}

				{#if data.films.length}
					<p class="mt-4 mb-3 text-sm text-ink-muted" role="status">
						{data.films.length}
						{data.films.length === 1 ? 'film' : 'films'}{data.page > 1 ? `, page ${data.page}` : ''}
					</p>
					<ul class="card-grid">
						{#each data.films as film, i (film.id)}
							<li><FilmCard {film} variant="landscape" priority={i < 4} defer={i >= 8} /></li>
						{/each}
					</ul>
				{:else}
					<p class="mt-4 text-ink-muted" role="status">
						No films match these filters.
						<a href={link({ decade: null, genre: null })} class="font-semibold text-ink underline">
							Clear filters
						</a>
					</p>
				{/if}
			</section>
			{#if data.page > 1 || data.hasMore}
				<nav aria-label="Search pages" class="mt-8 flex gap-2">
					{#if data.page > 1}
						<Button href={link({ page: data.page - 1 })} rel="prev">Previous</Button>
					{/if}
					{#if data.hasMore}
						<Button href={link({ page: data.page + 1 })} rel="next">More results</Button>
					{/if}
				</nav>
			{/if}
			{#if !data.strong && data.page === 1 && !filtering}<LookupOffer title={data.q} />{/if}
		{/if}
	</div>
</div>

<style>
	/* Chip rows scroll sideways on a phone instead of stacking into a tall block. */
	.scroller {
		overflow-x: auto;
		scrollbar-width: none;
		margin-inline: calc(var(--page-gutter, 1rem) * -1);
		padding-inline: var(--page-gutter, 1rem);
	}
	.scroller > :global(*) {
		flex: none;
	}
	@media (min-width: 40rem) {
		.scroller {
			flex-wrap: wrap;
			overflow: visible;
			margin-inline: 0;
			padding-inline: 0;
		}
	}
</style>
