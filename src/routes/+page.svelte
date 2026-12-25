<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import HeroCarousel from '#lib/components/HeroCarousel.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<SeoHead
	title="MovieLoom"
	description="Browse Filipino cinema by original title, with sourced facts, trailers and verified franchise viewing orders."
	url={page.url.origin + '/'}
	image={data.heroes[0]?.posterUrl}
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
{:else if !data.heroes.length}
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
	<HeroCarousel films={data.heroes} />
	<div id="shelves">
		{#if data.forYou.length}
			<section aria-labelledby="for-you-h" class="py-6">
				<header class="page-x mb-4">
					<h2 id="for-you-h" class="text-xl">For you</h2>
				</header>
				<ul
					aria-label="For you, scroll sideways for more"
					class="hide-scrollbar flex snap-x snap-mandatory scroll-px-(--page-gutter) gap-3 overflow-x-auto px-(--page-gutter) pt-2 pb-4 sm:gap-4"
				>
					{#each data.forYou as item, i (item.film.id)}
						<li
							class="grid w-[38vw] max-w-56 min-w-28 shrink-0 snap-start content-start gap-2 sm:w-44 lg:w-52"
						>
							<FilmCard film={item.film} defer={i >= 5} />
							<p class="text-xs text-ink-muted">{item.reason}</p>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#each data.shelves as shelf (shelf.id)}
			<Shelf {shelf} priorityFirst={false} />
		{/each}
	</div>
{/if}
