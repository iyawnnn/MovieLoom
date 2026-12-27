<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import Ambient from '#lib/components/Ambient.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import { genreLabel } from '#lib/genres.ts';
	import { DEFAULT_SORT, SORTS } from './params.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const pages = $derived(Math.max(1, Math.ceil(data.total / data.pageSize)));
	const category = $derived(data.category);
	/** Clear and Apply stay inside the open category. */
	const base = $derived(category ? `/browse?category=${category.id}` : '/browse');
	const active = $derived(
		[data.params.genre, data.params.decade, data.params.country, data.params.language].some(Boolean)
	);
	function href(p: number) {
		const q = new SvelteURLSearchParams(page.url.search);
		if (p <= 1) q.delete('page');
		else q.set('page', String(p));
		const s = q.toString();
		return '/browse' + (s ? `?${s}` : '');
	}
	// A category sets its own dates, so "Upcoming" inside one would mostly be an empty page.
	const sorts = $derived(SORTS.filter(([k]) => !category || k !== 'upcoming'));
	const select = 'select w-full';
</script>

<SeoHead
	title={category
		? category.title
		: data.params.genre
			? `${genreLabel(data.params.genre)} films`
			: 'Browse films'}
	description="Browse the MovieLoom catalog by genre, decade, country and language."
	url={page.url.origin + '/browse'}
/>

<Ambient src={data.films[0]?.backdropUrl ?? data.films[0]?.posterUrl} />

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<div class="page-x py-6 md:py-8">
	{#if category}
		<a
			href="/browse"
			class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-soft no-underline hover:text-ink"
		>
			<Icon name="chevron-left" size={14} /> All films
		</a>
	{/if}
	<h1 class="text-3xl">{category?.title ?? 'Browse'}</h1>
	<p class="mt-1 text-sm text-ink-muted">
		{data.total.toLocaleString('en-US')}
		{data.total === 1 ? 'film' : 'films'}{active
			? ' match your filters'
			: category
				? ''
				: data.params.sort === 'upcoming'
					? ' on the way'
					: ' in the catalog'}.
		{#if category?.hidesWatched}Films you have watched are left out.{/if}
	</p>

	<form method="GET" action="/browse" class="mt-5 grid grid-cols-2 items-end gap-3 md:grid-cols-6">
		{#if category}<input type="hidden" name="category" value={category.id} />{/if}
		<div>
			<label for="f-genre" class="mb-1 block text-xs font-semibold text-ink-muted">Genre</label>
			<select id="f-genre" name="genre" class={select}>
				<option value="">All genres</option>
				{#each data.facets.genres as g (g)}
					<option value={g} selected={g === data.params.genre}>{genreLabel(g)}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="f-decade" class="mb-1 block text-xs font-semibold text-ink-muted">Decade</label>
			<select id="f-decade" name="decade" class={select}>
				<option value="">Any decade</option>
				{#each data.facets.decades as d (d)}
					<option value={d} selected={d === data.params.decade}>{d}s</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="f-country" class="mb-1 block text-xs font-semibold text-ink-muted">Country</label>
			<select id="f-country" name="country" class={select}>
				<option value="">Any country</option>
				{#each data.facets.countries as c (c)}
					<option value={c} selected={c === data.params.country}>{c}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="f-language" class="mb-1 block text-xs font-semibold text-ink-muted">
				Language
			</label>
			<select id="f-language" name="language" class={select}>
				<option value="">Any language</option>
				{#each data.facets.languages as l (l)}
					<option value={l} selected={l === data.params.language}>{l}</option>
				{/each}
			</select>
		</div>
		<div>
			<label for="f-sort" class="mb-1 block text-xs font-semibold text-ink-muted">Sort</label>
			<select id="f-sort" name="sort" class={select}>
				{#if category}<option value="">Best match</option>{/if}
				{#each sorts as [value, label] (value)}
					<option {value} selected={value === (data.params.sort ?? (category ? '' : DEFAULT_SORT))}>
						{label}
					</option>
				{/each}
			</select>
		</div>
		<div class="col-span-2 flex gap-2 md:col-span-1">
			<button
				type="submit"
				class="min-h-11 flex-1 rounded-full bg-ink-soft px-5 text-sm font-semibold text-canvas hover:bg-ink"
			>
				Apply
			</button>
			{#if active}<Button href={base} variant="ghost">Clear</Button>{/if}
		</div>
	</form>
</div>

<div class="page-x pb-12">
	{#if data.failed}
		<ErrorState
			title="The catalog could not be loaded"
			description="Something went wrong on our side. Try again in a moment."
		/>
	{:else if data.films.length === 0}
		<EmptyState
			title={data.total > 0
				? 'That page is empty'
				: active
					? 'No films match these filters'
					: category
						? 'Nothing left to show here'
						: 'No films yet'}
			description={data.total > 0
				? 'There are no more films on this page.'
				: active
					? 'Remove a filter to see more.'
					: category?.hidesWatched
						? 'You may have watched everything in this category.'
						: 'The catalog is still being built. Check back soon.'}
		>
			{#snippet actions()}{#if active || data.total > 0}<Button
						href={data.total > 0 ? href(1) : base}
						variant="primary"
					>
						{data.total > 0 ? 'Back to page 1' : 'Clear filters'}
					</Button>{/if}{/snippet}
		</EmptyState>
	{:else}
		<ul class="card-grid">
			{#each data.films as film, i (film.id)}
				<li><FilmCard {film} variant="landscape" priority={i < 5} defer={i >= 10} /></li>
			{/each}
		</ul>
		{#if pages > 1}
			<nav aria-label="Pagination" class="mt-10 flex items-center justify-between gap-4">
				<Button
					href={href(data.params.page - 1)}
					aria-disabled={data.params.page <= 1}
					tabindex={data.params.page <= 1 ? -1 : undefined}
					rel="prev"
				>
					Previous
				</Button>
				<p class="text-sm text-ink-muted" aria-current="page">Page {data.params.page} of {pages}</p>
				<Button
					href={href(data.params.page + 1)}
					aria-disabled={data.params.page >= pages}
					tabindex={data.params.page >= pages ? -1 : undefined}
					rel="next"
				>
					Next
				</Button>
			</nav>
		{/if}
	{/if}
</div>
