<script lang="ts">
	import { page } from '$app/state';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import HeroCarousel from '#lib/components/HeroCarousel.svelte';
	import Rail from '#lib/components/Rail.svelte';
	import Shelf from '#lib/components/Shelf.svelte';
	import MoreShelves from '#lib/components/MoreShelves.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ForYou from '#lib/components/ForYou.svelte';
	import FranchiseCard from '#lib/components/FranchiseCard.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// Trending is TMDB's own order: places 1 to 10 open the page as a ranked row, the rest follow as Trending Now. A viewer's
	// watched films are left out, and the others keep their real place, so the numbers may skip.
	const RANKED = 10;
	const trending = $derived(data.shelves.find((s) => s.id === 'trending'));
	const place = (id: string) => trending?.places?.[id] ?? Infinity;
	const ten = $derived((trending?.films ?? []).filter((f) => place(f.id) <= RANKED));
	const top = $derived(
		trending && ten.length >= 4 && trending.films.some((f) => place(f.id) >= RANKED)
			? { ...trending, id: 'top-10', title: 'Top 10 this week', more: false, films: ten }
			: null
	);
	const ranks = $derived(Object.fromEntries((top?.films ?? []).map((f) => [f.id, place(f.id)])));
	const rows = $derived(
		data.shelves
			.map((s) =>
				s === trending && top ? { ...s, films: s.films.filter((f) => !ten.includes(f)) } : s
			)
			.filter((s) => s.id !== 'trending' || s.films.length >= 4)
	);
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
	<HeroCarousel films={data.heroes} signedIn={!!data.user} {ranks} />
	<div id="shelves">
		{#if data.forYou?.items.length}
			{#key data.chatOwner}
				<ForYou items={data.forYou.items} owner={data.chatOwner} />
			{/key}
		{/if}
		{#if top}
			<Shelf
				shelf={top}
				variant="ranked"
				note={top.films.length < RANKED
					? 'Films you have watched are left out. The numbers are their real places.'
					: undefined}
			/>
		{/if}
		{#each rows.slice(0, 3) as shelf (shelf.id)}
			<Shelf {shelf} variant={shelf.variant ?? 'landscape'} />
		{/each}
		{#if data.franchises.length}
			<Rail title="Featured Franchises" href="/franchises" captioned={false}>
				{#each data.franchises as f (f.slug)}
					<li
						class="w-[70vw] max-w-[27rem] shrink-0 snap-start sm:w-[38vw] lg:w-[25.5vw] xl:w-[21.5vw]"
					>
						<FranchiseCard franchise={f} level="h3" />
					</li>
				{/each}
			</Rail>
		{/if}
		{#each rows.slice(3) as shelf (shelf.id)}
			<Shelf {shelf} variant={shelf.variant ?? 'landscape'} />
		{/each}
		<MoreShelves next={data.next} order={data.order} version={data.shelves} />
		<div class="page-x pt-4 pb-6">
			<Button href="/browse">Browse the whole catalog</Button>
		</div>
	</div>
{/if}
