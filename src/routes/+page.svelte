<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import HeroCarousel from '#lib/components/HeroCarousel.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import MoreShelves from '#lib/components/MoreShelves.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import FranchiseCard from '#lib/components/FranchiseCard.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Collections sit after the first two shelves, so the page opens on films and the franchises follow above the fold of a second screen.
	// The hero already features these films: the "Recently added" row does not repeat them.
	const heroIds = $derived(data.heroes.map((h) => h.id));
	const before = $derived(
		data.shelves
			.slice(0, 2)
			.map((s) =>
				s.id === 'recent' ? { ...s, films: s.films.filter((f) => !heroIds.includes(f.id)) } : s
			)
	);
	const after = $derived(data.shelves.slice(2));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->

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
	<HeroCarousel films={data.heroes} signedIn={!!data.user} />
	<div id="shelves" class="-mt-2">
		{#if data.forYou?.items.length}
			<section aria-labelledby="for-you-h" class="py-(--space-shelf)">
				<header class="page-x mb-2.5">
					<h2 id="for-you-h" class="text-xl font-extrabold">For You</h2>
					{#if data.forYou.mode === 'popular'}
						<p class="text-sm text-ink-muted">
							Popular picks for now. Save, like or mark a few films watched and this row learns your
							taste.
						</p>
					{/if}
				</header>
				<ul
					aria-label="For you, scroll sideways for more"
					class="hide-scrollbar flex snap-x snap-proximity scroll-px-(--page-gutter) gap-3 overflow-x-auto px-(--page-gutter) py-2"
				>
					{#each data.forYou.items as item, i (item.film.id)}
						<li
							class="grid w-[32vw] max-w-44 min-w-28 shrink-0 snap-start content-start gap-1.5 sm:w-32 lg:w-36 2xl:w-40"
						>
							<FilmCard film={item.film} defer={i >= 5} reason={item.reason} />
							{#if data.forYou.mode === 'personal'}<p
									class="line-clamp-3 px-0.5 text-xs text-ink-muted"
								>
									{item.reason}
								</p>{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#each before as shelf, i (shelf.id)}
			<Shelf {shelf} variant={shelf.variant ?? 'landscape'} priorityFirst={i === 0 && false} />
		{/each}
		{#if data.franchises.length}
			<section aria-labelledby="home-franchises-h" class="py-(--space-shelf)">
				<header class="page-x mb-2.5 flex items-baseline gap-3">
					<h2 id="home-franchises-h" class="text-xl font-extrabold">Franchises and universes</h2>
					<a
						href="/franchises"
						class="inline-flex min-h-11 items-center text-sm font-semibold text-ink-muted hover:text-ink"
					>
						See all
					</a>
				</header>
				<ul
					aria-label="Franchises and universes, scroll sideways for more"
					class="hide-scrollbar flex snap-x snap-proximity scroll-px-(--page-gutter) gap-3 overflow-x-auto px-(--page-gutter) py-2"
				>
					{#each data.franchises as f (f.slug)}
						<li class="w-[64vw] max-w-72 min-w-44 shrink-0 snap-start sm:w-56 lg:w-64 2xl:w-72">
							<FranchiseCard franchise={f} compact level="h3" />
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#each after as shelf (shelf.id)}
			<Shelf {shelf} variant={shelf.variant ?? 'landscape'} />
		{/each}
		<MoreShelves next={data.next} order={data.order} />
		<div class="page-x pt-2 pb-4">
			<Button href="/browse">Browse the whole catalog</Button>
		</div>
	</div>
{/if}
