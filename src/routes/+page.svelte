<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import FilmHero from '#lib/components/FilmHero.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<SeoHead
	title="MovieLoom"
	description="Browse Filipino cinema by original title, with sourced facts, trailers and verified franchise viewing orders."
	url={page.url.origin + '/'}
	image={data.hero?.film.posterUrl}
/>

{#if data.failed}
	<h1 class="sr-only">MovieLoom</h1>
	<div class="page-x py-16">
		<ErrorState
			title="The catalog could not be loaded"
			description="Something went wrong on our side. Try again in a moment."
		>
			{#snippet actions()}<Button href="/" variant="primary">Try again</Button>{/snippet}
		</ErrorState>
	</div>
{:else if !data.hero}
	<h1 class="sr-only">MovieLoom</h1>
	<div class="page-x py-16">
		<EmptyState
			title="The catalog is still being built"
			description="No films are published yet. Films appear here once they have been ingested from Wikidata."
		>
			{#snippet actions()}<Button href="/search">Search</Button>{/snippet}
		</EmptyState>
	</div>
{:else}
	<FilmHero film={data.hero.film} priority>
		<p class="max-w-xl text-ink-muted">{data.hero.why}</p>
		<div class="flex flex-wrap gap-3 pt-2">
			<Button href="/film/{data.hero.film.id}" variant="primary">Open film</Button>
			<Button href="/browse">Browse the catalog</Button>
		</div>
	</FilmHero>
	<div class="page-x pt-10">
		<p class="max-w-prose text-ink-muted">
			Filipino cinema, listed under its original title. Every fact links back to a source.
		</p>
	</div>
	{#each data.shelves as shelf (shelf.id)}
		<Shelf {shelf} priorityFirst={false} />
	{/each}
	<p class="page-x pb-10 text-sm">
		<a
			href={resolve('/series')}
			class="inline-flex min-h-11 items-center text-amber-strong underline"
		>
			See verified franchise viewing orders
		</a>
	</p>
{/if}
