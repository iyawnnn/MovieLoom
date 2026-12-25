<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import LookupOffer from '#lib/components/LookupOffer.svelte';
	import { genreLabel } from '#lib/genres.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Filters narrow the films already on this page of results; they never change the search itself.
	let decade = $state<number | null>(null);
	let genre = $state<string | null>(null);
	$effect(() => {
		void data.q;
		void data.page;
		decade = null;
		genre = null;
	});

	const decades = $derived(
		[
			...new Set(data.films.flatMap((f) => (f.year === null ? [] : [Math.floor(f.year / 10) * 10])))
		].sort((a, b) => b - a)
	);
	const genres = $derived.by(() => {
		const n: Record<string, number> = {};
		for (const f of data.films) for (const g of f.genres) n[g] = (n[g] ?? 0) + 1;
		return Object.keys(n)
			.sort((a, b) => n[b] - n[a])
			.slice(0, 8);
	});
	const shown = $derived(
		data.films.filter(
			(f) =>
				(decade === null || (f.year !== null && Math.floor(f.year / 10) * 10 === decade)) &&
				(genre === null || f.genres.includes(genre))
		)
	);
	const filtering = $derived(decade !== null || genre !== null);
	const nothing = $derived(
		data.films.length === 0 &&
			data.series.length === 0 &&
			data.franchises.length === 0 &&
			data.people.length === 0
	);

	const chip =
		'inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 text-sm font-semibold text-ink transition-colors duration-(--duration-fast) hover:bg-raised aria-pressed:border-accent-deep aria-pressed:bg-accent-deep aria-pressed:text-accent-ink';
	const rowLink =
		'inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2 no-underline hover:border-line-strong hover:bg-raised';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title={data.q ? `Search: ${data.q}` : 'Search'}
	description="Search MovieLoom by title, original title, director, cast or franchise."
	url={page.url.origin + '/search'}
/>

<div class="page-x py-6 md:py-8">
	<h1 class="text-xl font-extrabold [overflow-wrap:anywhere]">
		{data.q ? `Results for “${data.q}”` : 'Search'}
	</h1>
	{#if data.q.length >= 2 && !data.failed && !nothing}
		<p class="mt-1 text-sm text-ink-muted" role="status">
			{data.films.length}
			{data.films.length === 1 ? 'film' : 'films'} on this page{data.hasMore
				? ', more on the next'
				: ''}{data.franchises.length || data.people.length || data.series.length
				? ', plus matching collections or people'
				: ''}.
		</p>
	{/if}

	<div class="mt-6">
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
		{:else if nothing}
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
				<section aria-labelledby="search-collections" class="mb-8">
					<h2 id="search-collections" class="mb-3 text-lg font-bold">Franchises and series</h2>
					<ul class="flex flex-wrap gap-3">
						{#each data.franchises as f (f.slug)}
							<li>
								<a href="/franchises/{encodeURIComponent(f.slug)}" class={rowLink}>
									<span class="font-semibold">{f.name}</span>
									<span class="text-sm text-ink-muted">
										{f.kind === 'universe' ? 'Universe, ' : ''}{f.films}
										{f.films === 1 ? 'film' : 'films'}
									</span>
								</a>
							</li>
						{/each}
						{#each data.series as s (s.id)}
							<li>
								<a href="/series/{encodeURIComponent(s.id)}" class={rowLink}>
									<span class="font-semibold">{s.name}</span>
									<span class="text-sm text-ink-muted">Series, {s.films} films</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if data.people.length}
				<section aria-labelledby="search-people" class="mb-8">
					<h2 id="search-people" class="mb-3 text-lg font-bold">People</h2>
					<ul class="flex flex-wrap gap-3">
						{#each data.people as person (person.id)}
							<li>
								<a href="/search?q={encodeURIComponent(person.name)}" class={rowLink}>
									<span class="font-semibold">{person.name}</span>
									<span class="text-sm text-ink-muted">
										{person.films}
										{person.films === 1 ? 'film' : 'films'}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if data.films.length}
				<section aria-labelledby="search-films">
					<div class="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
						<h2 id="search-films" class="text-lg font-bold">Films</h2>
						{#if decades.length > 1 || genres.length > 1}
							<p class="text-sm text-ink-muted">Filters apply to this page of results.</p>
						{/if}
					</div>
					{#if decades.length > 1}
						<div role="group" aria-label="Decade" class="scroller mb-2 flex gap-2">
							{#each decades as d (d)}
								<button
									type="button"
									class={chip}
									aria-pressed={decade === d}
									onclick={() => (decade = decade === d ? null : d)}
								>
									{d}s
								</button>
							{/each}
						</div>
					{/if}
					{#if genres.length > 1}
						<div role="group" aria-label="Genre" class="scroller mb-4 flex gap-2">
							{#each genres as g (g)}
								<button
									type="button"
									class={chip}
									aria-pressed={genre === g}
									onclick={() => (genre = genre === g ? null : g)}
								>
									{genreLabel(g)}
								</button>
							{/each}
						</div>
					{/if}
					{#if shown.length}
						<ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
							{#each shown as film, i (film.id)}
								<li><FilmCard {film} priority={i < 4} defer={i >= 8} /></li>
							{/each}
						</ul>
					{:else}
						<p class="text-ink-muted" role="status">
							None of these match the filters.
							<button
								type="button"
								class="font-semibold text-ink underline"
								onclick={() => {
									decade = null;
									genre = null;
								}}
							>
								Clear filters
							</button>
						</p>
					{/if}
					{#if filtering && shown.length}
						<p class="mt-4 text-sm text-ink-muted" role="status">
							Showing {shown.length} of {data.films.length} on this page.
						</p>
					{/if}
				</section>
			{/if}
			{#if data.page > 1 || data.hasMore}
				<nav aria-label="Search pages" class="mt-8 flex gap-3">
					{#if data.page > 1}
						<Button href="/search?q={encodeURIComponent(data.q)}&page={data.page - 1}">
							Previous
						</Button>
					{/if}
					{#if data.hasMore}
						<Button href="/search?q={encodeURIComponent(data.q)}&page={data.page + 1}">
							More results
						</Button>
					{/if}
				</nav>
			{/if}
			{#if !data.strong && data.page === 1}<LookupOffer title={data.q} />{/if}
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
