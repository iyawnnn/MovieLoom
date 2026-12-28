<script lang="ts">
	import { page } from '$app/state';
	import type { loadHome } from '../server/home-page';
	import type { FilmSummary, MediaKind, MediaScope, Shelf as ShelfData } from '../types';
	import Button from './Button.svelte';
	import EmptyState from './EmptyState.svelte';
	import ErrorState from './ErrorState.svelte';
	import ForYou from './ForYou.svelte';
	import FranchiseCard from './FranchiseCard.svelte';
	import HeroCarousel from './HeroCarousel.svelte';
	import MoreShelves from './MoreShelves.svelte';
	import Rail from './Rail.svelte';
	import ScopeTabs from './ScopeTabs.svelte';
	import SeoHead from './SeoHead.svelte';
	import Shelf from './Shelf.svelte';

	// Home, Movies and TV Shows: one page. The scope decides which titles are in it and how it introduces itself, nothing else.
	let {
		data
	}: {
		data: Awaited<ReturnType<typeof loadHome>> & { chatOwner: string; user?: unknown };
	} = $props();

	const ABOUT: Record<MediaScope, { path: string; title: string; description: string }> = {
		all: {
			path: '/',
			title: 'MovieLoom',
			description:
				'Find a film or a show to watch, with sourced facts, trailers and verified franchise viewing orders.'
		},
		film: {
			path: '/movies',
			title: 'Movies',
			description:
				'Trending, new and top rated movies, Filipino cinema by original title, trailers and sourced facts.'
		},
		show: {
			path: '/tv',
			title: 'TV Shows',
			description:
				'Trending, new and top rated TV shows, from anime and K-dramas to Filipino series, with trailers and sourced facts.'
		}
	};
	const about = $derived(ABOUT[data.scope]);

	// Trending is TMDB's own order: places 1 to 10 of each kind are a ranked row, the rest follow as Trending Now.
	const RANKED = 10;
	const trending = $derived(data.shelves.find((s) => s.id === 'trending'));
	function topTen(kind: MediaKind, title: string): ShelfData | null {
		const films = (trending?.films ?? []).filter((f) => f.kind === kind).slice(0, RANKED);
		return trending && films.length === RANKED
			? { ...trending, id: `top-10-${kind}`, title, more: undefined, films }
			: null;
	}
	const movies = $derived(topTen('film', 'Top 10 Movies'));
	const shows = $derived(topTen('show', 'Top 10 TV Shows'));
	const ranks = $derived(
		Object.fromEntries(
			[movies, shows].flatMap((s) =>
				(s?.films ?? []).map((f: FilmSummary, i: number) => [f.id, i + 1])
			)
		)
	);
	const rest = $derived.by(() => {
		if (!trending) return null;
		const films = trending.films.filter((f) => !ranks[f.id]).slice(0, 20);
		return films.length >= 4 ? { ...trending, films } : null;
	});
	const others = $derived(data.shelves.filter((s) => s !== trending));
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->

<SeoHead
	title={about.title}
	description={about.description}
	url={page.url.origin + about.path}
	image={data.heroes[0]?.posterUrl}
/>

<!-- On a phone the bottom bar has room for four places, so the way to Movies and TV Shows is here. From lg up they are in the header. -->
<div class="page-x pt-1 pb-3 lg:hidden">
	<ScopeTabs
		scope={data.scope}
		href={(s: MediaScope) => ABOUT[s].path}
		label="Movies or TV shows"
	/>
</div>

{#if data.failed}
	<h1 class="sr-only">{about.title}</h1>
	<div class="page-x py-16">
		<ErrorState
			title="The catalog could not be loaded"
			description="Something went wrong on our side. Try again in a moment."
		>
			{#snippet actions()}<Button href={about.path} variant="primary">Try again</Button>{/snippet}
		</ErrorState>
	</div>
{:else if !data.heroes.length}
	<h1 class="sr-only">{about.title}</h1>
	<div class="page-x py-16">
		<EmptyState
			title={data.scope === 'show' ? 'No TV shows yet' : 'The catalog is still being built'}
			description="Titles appear here once they have been added to the catalog."
		>
			{#snippet actions()}<Button href="/search">Search</Button>{/snippet}
		</EmptyState>
	</div>
{:else}
	{#key data.scope}
		<HeroCarousel films={data.heroes} signedIn={!!data.user} {ranks} />
		<div id="shelves">
			{#if data.forYou?.items.length}
				{#key data.chatOwner}
					<ForYou items={data.forYou.items} owner={data.chatOwner} scope={data.scope} />
				{/key}
			{/if}
			{#if movies}<Shelf shelf={movies} variant="ranked" />{/if}
			{#if data.scope !== 'show' && rest}<Shelf shelf={rest} />{/if}
			{#if shows}<Shelf shelf={shows} variant="ranked" />{/if}
			{#if data.scope === 'show' && rest}<Shelf shelf={rest} />{/if}
			{#each others.slice(0, 2) as shelf (shelf.id)}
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
			{#each others.slice(2) as shelf (shelf.id)}
				<Shelf {shelf} variant={shelf.variant ?? 'landscape'} />
			{/each}
			<MoreShelves next={data.next} order={data.order} owner={data.chatOwner} scope={data.scope} />
		</div>
	{/key}
{/if}
