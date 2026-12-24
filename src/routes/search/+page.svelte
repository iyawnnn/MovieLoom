<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import LookupOffer from '#lib/components/LookupOffer.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title={data.q ? `Search: ${data.q}` : 'Search'}
	description="Search MovieLoom by title, original title, director, cast or franchise."
	url={page.url.origin + '/search'}
/>

<div class="page-x py-10">
	<h1 class="title-display text-3xl [overflow-wrap:anywhere]">
		{data.q ? `Results for “${data.q}”` : 'Search'}
	</h1>
	{#if data.q.length >= 2 && !data.failed}
		<p class="mt-2 text-ink-muted" role="status">
			{data.films.length}{data.hasMore ? '+' : ''}
			{data.films.length === 1 ? 'film' : 'films'}{data.people.length || data.series.length
				? ', with matching people or series'
				: ''}.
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
			{#if data.people.length}
				<p class="mb-6 text-ink-muted">
					People:
					{#each data.people as person, i (person.id)}
						{i ? ', ' : ''}<a
							href="/search?q={encodeURIComponent(person.name)}"
							class="text-accent-strong underline"
						>
							{person.name}
						</a>
						({person.films})
					{/each}
				</p>
			{/if}
			{#if data.series.length}
				<section aria-labelledby="search-series" class="mb-8">
					<h2 id="search-series" class="mb-2 text-xl">Series and franchises</h2>
					<ul class="divide-y divide-line">
						{#each data.series as series (series.id)}
							<li>
								<a
									href="/series/{encodeURIComponent(series.id)}"
									class="inline-flex min-h-11 items-center text-accent-strong underline"
								>
									{series.name}<span class="ml-2 text-sm text-ink-muted">{series.films} films</span>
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
