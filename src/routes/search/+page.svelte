<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, goto } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import Ambient from '#lib/components/Ambient.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import LookupOffer from '#lib/components/LookupOffer.svelte';
	import Poster from '#lib/components/Poster.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { genreLabel } from '#lib/genres.ts';
	import { openQuickView } from '#lib/quickview.svelte.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The address is the state: every pause in typing replaces it, the load reads it, and Back restores it.
	const PAUSE = 220;
	// svelte-ignore state_referenced_locally
	let text = $state(data.q);
	let input = $state<HTMLInputElement>();
	let timer = $state<ReturnType<typeof setTimeout>>();

	const typed = $derived(text.trim().slice(0, 100));
	const busy = $derived(timer !== undefined || navigating.to?.url.pathname === '/search');
	const nothing = $derived(
		!data.films.length && !data.series.length && !data.franchises.length && !data.people.length
	);
	const filtering = $derived(data.decade !== undefined || !!data.genre);
	const best = $derived(data.best ? data.films[0] : null);
	// A series under the name of a franchise already listed is the same thing with fewer films.
	const series = $derived(
		data.series.filter((s) => !data.franchises.some((f) => f.name === s.name))
	);
	const rest = $derived(best ? data.films.slice(1) : data.films);
	const SORTS = [
		['relevance', 'Best match'],
		['newest', 'Newest'],
		['rating', 'Top rated']
	] as const;

	onMount(() => {
		// Arriving to search: ready to type. Coming back to results: leave the keyboard down.
		if (!data.q) input?.focus();
		return () => clearTimeout(timer);
	});
	// A link, Back or Forward changed the address: follow it. Our own `goto` must not, or a late answer would undo typing.
	afterNavigate(({ type }) => {
		if (type !== 'goto') text = data.q;
	});

	function go() {
		clearTimeout(timer);
		timer = undefined;
		const q = typed.length < 2 ? '' : typed;
		if (q === data.q && !navigating.to) return;
		// A new query starts at page one without the old filters; the chosen order stays.
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
		void goto(q ? link({ decade: null, genre: null }, q) : '/search', {
			replace: true,
			reset: false
		});
	}
	function onInput() {
		clearTimeout(timer);
		timer = setTimeout(go, PAUSE);
	}
	function clear() {
		text = '';
		go();
		input?.focus();
	}

	// Filters are links to the same search with one parameter changed, so they are shareable and work without JavaScript.
	function link(patch: Record<string, string | number | null>, q = data.q) {
		const next: Record<string, string | number | null | undefined> = {
			q,
			decade: data.decade,
			genre: data.genre,
			sort: data.sort === 'relevance' ? null : data.sort,
			...patch
		};
		return `/search?${Object.entries(next)
			.filter(([, v]) => v !== null && v !== undefined)
			.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
			.join('&')}`;
	}

	const chip =
		'inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-ink no-underline transition-colors duration-(--duration-fast) bg-ink/8 hover:bg-ink/15 aria-[current=true]:bg-ink aria-[current=true]:text-canvas';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title={data.q ? `Search: ${data.q}` : 'Search'}
	description="Search MovieLoom by title, original title, director, cast or franchise."
	url={page.url.origin + '/search'}
/>

<Ambient src={data.films[0]?.backdropUrl ?? data.films[0]?.posterUrl} />

<!-- Preloading on hover would start a second search and cancel the one being typed. -->
<div class="page-x pt-4 pb-10 md:pt-8" data-sveltekit-preload-data="off">
	<h1 class="sr-only">{data.q ? `Results for “${data.q}”` : 'Search'}</h1>

	<form
		action="/search"
		method="GET"
		role="search"
		class="relative"
		onsubmit={(e) => {
			e.preventDefault();
			go();
		}}
	>
		<label for="search-q" class="sr-only">Search films, people and franchises</label>
		<span
			class="pointer-events-none absolute inset-y-0 left-5 grid place-items-center text-ink-soft md:left-8"
		>
			<Icon name="search" size={26} />
		</span>
		<input
			bind:this={input}
			bind:value={text}
			id="search-q"
			name="q"
			type="search"
			oninput={onInput}
			placeholder="Search films, people, franchises"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="search"
			maxlength="100"
			class="h-16 w-full rounded-xl bg-ink/10 pr-16 pl-14 text-xl font-semibold text-ink ring-1 ring-ink/12 transition-colors duration-(--duration-fast) ring-inset placeholder:font-medium placeholder:text-ink-soft/75 focus:bg-ink/14 md:h-22 md:pr-24 md:pl-20 md:text-3xl [&::-webkit-search-cancel-button]:hidden"
		/>
		{#if text}
			<IconButton
				icon="close"
				label="Clear search"
				class="absolute! inset-y-0 right-2.5 my-auto md:right-5 md:size-12"
				onclick={clear}
			/>
		{/if}
		<button type="submit" class="sr-only">Search</button>
	</form>

	{#if data.q && (data.films.length || filtering)}
		<div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
			<nav aria-label="Sort" class="flex w-fit rounded-full bg-ink/8 p-1">
				{#each SORTS as [id, label] (id)}
					<a
						href={link({ sort: id === 'relevance' ? null : id })}
						data-sveltekit-reset="false"
						data-sveltekit-replacestate
						aria-current={data.sort === id ? 'true' : undefined}
						class="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-ink-soft no-underline transition-colors duration-(--duration-fast) hover:text-ink aria-[current=true]:bg-ink aria-[current=true]:text-canvas sm:px-5"
					>
						{label}
					</a>
				{/each}
			</nav>
			{#if filtering}
				<a
					href={link({ decade: null, genre: null })}
					class="inline-flex min-h-11 items-center text-sm font-semibold underline"
				>
					Clear filters
				</a>
			{/if}
			{#if data.facets.decades.length > 1 || data.facets.genres.length > 1 || filtering}
				<details class="open:w-full" open={filtering}>
					<summary
						class="inline-flex min-h-11 items-center text-sm font-semibold text-ink-soft hover:text-ink"
					>
						Filter by genre or decade
					</summary>
					<nav aria-label="Genre" class="mt-1 flex flex-wrap gap-1.5">
						{#each data.facets.genres as g (g.value)}
							<a
								href={link({ genre: data.genre === g.value ? null : g.value })}
								data-sveltekit-reset="false"
								aria-current={data.genre === g.value ? 'true' : undefined}
								class={chip}
							>
								{genreLabel(g.value)}
								<span class="font-medium tabular-nums opacity-70">{g.count}</span>
							</a>
						{/each}
					</nav>
					<nav aria-label="Decade" class="mt-1.5 flex flex-wrap gap-1.5">
						{#each data.facets.decades as d (d.value)}
							<a
								href={link({ decade: data.decade === Number(d.value) ? null : d.value })}
								data-sveltekit-reset="false"
								aria-current={data.decade === Number(d.value) ? 'true' : undefined}
								class={chip}
							>
								{d.value}s <span class="font-medium tabular-nums opacity-70">{d.count}</span>
							</a>
						{/each}
					</nav>
				</details>
			{/if}
		</div>
	{/if}

	<p class="sr-only" role="status">
		{#if busy}Searching{:else if data.q && !data.failed}{data.films.length}{data.hasMore
				? ' or more'
				: ''} films found{/if}
	</p>

	<div
		class="mt-7 transition-opacity duration-(--duration-base) {busy && data.films.length
			? 'opacity-60'
			: ''}"
		aria-busy={busy}
	>
		{#if busy && typed.length >= 2 && !data.films.length}
			<div class="results">
				{#each { length: 8 }, i (i)}<Skeleton shape="landscape" />{/each}
			</div>
		{:else if data.failed}
			<ErrorState
				title="Search is unavailable"
				description="Something went wrong on our side, or you are offline. Try again in a moment."
			>
				{#snippet actions()}<Button href={link({})} variant="primary" data-sveltekit-reload>
						Try again
					</Button>{/snippet}
			</ErrorState>
		{:else if !data.q}
			<EmptyState
				title="Search by title, director or cast"
				description="Results appear as you type. Original titles, alternative titles and small typos work too; add a year to tell remakes apart."
			>
				{#snippet actions()}<Button href="/browse">Browse instead</Button>{/snippet}
			</EmptyState>
		{:else if nothing && !filtering}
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
			{#if data.franchises.length || data.series.length || data.people.length}
				<div class="mb-6 flex flex-wrap gap-x-10 gap-y-3">
					{#if data.franchises.length || data.series.length}
						<section
							aria-labelledby="search-collections"
							class="flex flex-wrap items-center gap-x-4 gap-y-2"
						>
							<h2 id="search-collections" class="text-base">Franchises</h2>
							<ul class="flex flex-wrap gap-2">
								{#each data.franchises as f (f.slug)}
									<li>
										<a href="/franchises/{encodeURIComponent(f.slug)}" class={chip}>
											<Icon name="layers" size={16} />
											{f.name}
											<span class="font-medium text-ink-muted">
												{f.films}
												{f.films === 1 ? 'film' : 'films'}
											</span>
										</a>
									</li>
								{/each}
								{#each series as s (s.id)}
									<li>
										<a href="/series/{encodeURIComponent(s.id)}" class={chip}>
											<Icon name="layers" size={16} />
											{s.name}
											<span class="font-medium text-ink-muted">{s.films} films</span>
										</a>
									</li>
								{/each}
							</ul>
						</section>
					{/if}
					{#if data.people.length}
						<section
							aria-labelledby="search-people"
							class="flex flex-wrap items-center gap-x-4 gap-y-2"
						>
							<h2 id="search-people" class="text-base">People</h2>
							<ul class="flex flex-wrap gap-2">
								{#each data.people as person (person.id)}
									<li>
										<a href="/search?q={encodeURIComponent(person.name)}" class={chip}>
											<Icon name="user" size={16} />
											{person.name}
											<span class="font-medium text-ink-muted">
												{person.films}
												{person.films === 1 ? 'film' : 'films'}
											</span>
										</a>
									</li>
								{/each}
							</ul>
						</section>
					{/if}
				</div>
			{/if}

			<section aria-labelledby="search-films">
				<h2
					id="search-films"
					class={data.franchises.length || data.series.length || data.people.length
						? 'mb-3 text-base'
						: 'sr-only'}
				>
					Films
				</h2>
				{#if data.films.length}
					<ul class="results">
						{#if best && data.best}
							<li class="best group relative isolate flex overflow-hidden rounded-lg">
								<div class="absolute inset-0 -z-10">
									<!-- The wordless still: the title is set over it. -->
									<Poster
										film={{ ...best, cardUrl: null }}
										kind="backdrop"
										decorative
										priority
										sizes="(min-width: 1024px) 46vw, 92vw"
										class="size-full! rounded-none!"
									/>
								</div>
								<div class="hero-scrim absolute inset-0 -z-10"></div>
								<div class="mt-auto grid gap-2.5 p-5 md:p-7 xl:p-9">
									<h3 class="text-3xl [overflow-wrap:anywhere] xl:text-4xl">
										<a href="/film/{best.id}" class="no-underline hover:underline">{best.title}</a>
									</h3>
									<p class="flex flex-wrap items-center gap-x-4 text-sm font-semibold">
										{#if best.rating}
											<span class="inline-flex items-center gap-1.5">
												<span class="text-gold"><Icon name="star" size={13} filled /></span>
												<span class="sr-only">Rated</span>
												{best.rating.score.toFixed(1)}
												<span class="sr-only">out of 10 on {best.rating.source}</span>
											</span>
										{/if}
										{#if best.year}<span>{best.year}</span>{/if}
										{#each best.genres.slice(0, 2) as g (g)}<span>{genreLabel(g)}</span>{/each}
									</p>
									{#if data.best.overview}
										<p class="line-clamp-2 max-w-[52ch] text-sm text-ink-soft md:text-base">
											{data.best.overview}
										</p>
									{/if}
									<div class="mt-1.5 flex flex-wrap gap-2.5">
										{#if data.best.hasTrailer}
											<Button
												variant="primary"
												onclick={() => openQuickView(best.id, { trailer: true })}
											>
												<Icon name="play" size={16} filled /> Watch trailer
											</Button>
										{/if}
										<Button
											variant={data.best.hasTrailer ? 'secondary' : 'primary'}
											class={data.best.hasTrailer ? 'backdrop-blur-md' : ''}
											onclick={() => openQuickView(best.id)}
										>
											<Icon name="info" size={16} /> Quick view
										</Button>
									</div>
								</div>
							</li>
						{/if}
						{#each rest as film, i (film.id)}
							<li>
								<FilmCard {film} variant="landscape" priority={i < 2} defer={i >= 8} />
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-ink-muted">
						No films match these filters.
						<a href={link({ decade: null, genre: null })} class="font-semibold text-ink underline">
							Clear filters
						</a>
					</p>
				{/if}
			</section>
			{#if data.page > 1 || data.hasMore}
				<nav aria-label="Search pages" class="mt-8 flex gap-2">
					{#if data.page > 1}
						<Button href={link({ page: data.page - 1 })} rel="prev">Previous</Button>
					{/if}
					{#if data.hasMore}
						<Button href={link({ page: data.page + 1 })} rel="next">More results</Button>
					{/if}
				</nav>
			{/if}
			{#if !data.strong && data.page === 1 && !filtering}<LookupOffer title={data.q} />{/if}
		{/if}
	</div>
</div>

<style>
	.results {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1.5rem 0.875rem;
	}
	.best {
		grid-column: span 2;
		min-height: 22rem;
	}
	@media (min-width: 64rem) {
		.results {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
		.best {
			grid-row: span 2;
		}
	}
</style>
