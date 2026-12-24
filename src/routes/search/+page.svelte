<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title={data.q ? `Search: ${data.q}` : 'Search'}
	description="Search MovieLoom by title, original title, director or cast."
	url={page.url.origin + '/search'}
/>

<div class="page-x py-10">
	<h1 class="title-display text-3xl [overflow-wrap:anywhere]">
		{data.q ? `Results for “${data.q}”` : 'Search'}
	</h1>
	{#if data.q.length >= 2 && !data.failed}
		<p class="mt-2 text-ink-muted" role="status">
			{data.films.length}
			{data.films.length === 1 ? 'film' : 'films'} and {data.series.length} series found.
		</p>
	{/if}

	<div class="mt-8">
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
		{:else if data.films.length === 0 && data.series.length === 0}
			<EmptyState
				title="No films or series match that search"
				description="Check the spelling, try the original title, or browse by genre and decade."
			>
				{#snippet actions()}<Button href="/browse" variant="primary">
						Browse the catalog
					</Button>{/snippet}
			</EmptyState>
		{:else}
			{#if data.series.length}
				<section aria-labelledby="search-series" class="mb-8">
					<h2 id="search-series" class="mb-2 text-xl">Series</h2>
					<ul class="divide-y divide-line">
						{#each data.series as series (series.id)}
							<li>
								<a
									href="/series/{encodeURIComponent(series.id)}"
									class="inline-flex min-h-11 items-center text-amber-strong underline"
								>
									{series.name}
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if data.films.length}
				<ul class="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
					{#each data.films as film, i (film.id)}
						<li><FilmCard {film} priority={i < 4} defer={i >= 8} /></li>
					{/each}
				</ul>
			{/if}
		{/if}
	</div>
</div>
