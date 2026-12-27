<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import Ambient from '#lib/components/Ambient.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Dropdown from '#lib/components/Dropdown.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import Pagination from '#lib/components/Pagination.svelte';
	import Icon from '#lib/ui/Icon.svelte';
	import ScopeTabs from '#lib/components/ScopeTabs.svelte';
	import { countOf, TYPE_PARAM } from '#lib/media.ts';
	import { genreLabel } from '#lib/genres.ts';
	import { DEFAULT_SORT, sortsFor } from './params.ts';
	import type { MediaScope } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const pages = $derived(Math.max(1, Math.ceil(data.total / data.pageSize)));
	const category = $derived(data.category);
	/** This page with some of its filters changed (empty removes one), back at page 1. */
	function at(change: Record<string, string | null>) {
		const q = new SvelteURLSearchParams(page.url.search);
		q.delete('page');
		for (const [k, v] of Object.entries(change)) {
			if (v) q.set(k, v);
			else q.delete(k);
		}
		const s = q.toString();
		return '/discover' + (s ? `?${s}` : '');
	}
	/** Clear stays inside the open category and the chosen kind. */
	const base = $derived(at({ genre: null, decade: null, country: null, language: null }));
	const active = $derived(
		[data.params.genre, data.params.decade, data.params.country, data.params.language].some(Boolean)
	);
	function href(p: number) {
		const q = new SvelteURLSearchParams(page.url.search);
		if (p <= 1) q.delete('page');
		else q.set('page', String(p));
		const s = q.toString();
		return '/discover' + (s ? `?${s}` : '');
	}
	// A category sets its own dates, so "Upcoming" inside one would mostly be an empty page.
	const sorts = $derived(sortsFor(data.scope).filter(([k]) => !category || k !== 'upcoming'));
	const what = $derived(countOf(2, data.scope).slice(2));
</script>

<SeoHead
	title={category
		? category.title
		: data.params.genre
			? `${genreLabel(data.params.genre)} ${what}`
			: `Discover ${what === 'titles' ? 'movies and TV shows' : what}`}
	description="Discover movies and TV shows by genre, decade, country and language."
	url={page.url.origin + '/discover'}
/>

<Ambient src={data.films[0]?.backdropUrl ?? data.films[0]?.posterUrl} />

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<div class="page-x py-6 md:py-8">
	{#if category}
		<a
			href="/discover"
			class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-ink-soft no-underline hover:text-ink"
		>
			<Icon name="chevron-left" size={14} /> Discover
		</a>
	{/if}
	<h1 class="text-3xl">{category?.title ?? 'Discover'}</h1>
	<p class="mt-1 text-sm text-ink-muted">
		{countOf(data.total, data.scope)}{active
			? ' match your filters'
			: category
				? ''
				: data.params.sort === 'upcoming'
					? ' on the way'
					: ' in the catalog'}.
		{#if category?.hidesWatched}Titles you have watched are left out.{/if}
	</p>

	<div class="mt-5 grid gap-3">
		{#if !category?.fixed}
			<ScopeTabs scope={data.scope} href={(s: MediaScope) => at({ type: TYPE_PARAM[s] })} stay />
		{/if}
		<div class="flex flex-wrap items-center gap-2">
			<Dropdown
				label="Genre"
				all=""
				value={data.params.genre ?? ''}
				options={[
					{ value: '', label: 'All genres' },
					...data.facets.genres.map((g) => ({ value: g, label: genreLabel(g) }))
				]}
				href={(v: string) => at({ genre: v })}
			/>
			<Dropdown
				label="Decade"
				all=""
				value={String(data.params.decade ?? '')}
				options={[
					{ value: '', label: 'Any decade' },
					...data.facets.decades.toReversed().map((d) => ({ value: String(d), label: `${d}s` }))
				]}
				href={(v: string) => at({ decade: v })}
			/>
			<Dropdown
				label="Country"
				all=""
				value={data.params.country ?? ''}
				options={[
					{ value: '', label: 'Any country' },
					...data.facets.countries.map((c) => ({ value: c, label: c }))
				]}
				href={(v: string) => at({ country: v })}
			/>
			<Dropdown
				label="Language"
				all=""
				value={data.params.language ?? ''}
				options={[
					{ value: '', label: 'Any language' },
					...data.facets.languages.map((l) => ({ value: l, label: l }))
				]}
				href={(v: string) => at({ language: v })}
			/>
			{#if active}
				<Button href={base} variant="ghost">Clear</Button>
			{/if}
			<div class="sm:ml-auto">
				<Dropdown
					label="Sort"
					value={data.params.sort ?? (category ? '' : DEFAULT_SORT)}
					options={[
						...(category ? [{ value: '', label: 'Best match' }] : []),
						...sorts.map(([value, label]) => ({ value, label }))
					]}
					href={(v: string) => at({ sort: v })}
				/>
			</div>
		</div>
	</div>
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
					? `No ${what} match these filters`
					: category
						? 'Nothing left to show here'
						: `No ${what} yet`}
			description={data.total > 0
				? 'There is nothing more on this page.'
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
		<Pagination page={data.params.page} {pages} {href} />
	{/if}
</div>
