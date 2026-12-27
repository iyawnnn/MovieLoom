<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { afterNavigate, goto, invalidate } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import Ambient from '#lib/components/Ambient.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ErrorState from '#lib/components/ErrorState.svelte';
	import FilmCard from '#lib/components/FilmCard.svelte';
	import IconButton from '#lib/components/IconButton.svelte';
	import LookupOffer from '#lib/components/LookupOffer.svelte';
	import Poster from '#lib/components/Poster.svelte';
	import ScopeTabs from '#lib/components/ScopeTabs.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import { genreLabel } from '#lib/genres.ts';
	import { countOf, holdings, runLabel, SCOPES, titleHref, TYPE_PARAM } from '#lib/media.ts';
	import { addRecent, loadRecent, removeRecent } from '#lib/recent-searches.ts';
	import Icon from '#lib/ui/Icon.svelte';
	import { centerCurrent } from '#lib/center-current.ts';
	import type { MediaScope } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The address is the state: every pause in typing replaces it, the load reads it, and Back restores it.
	const PAUSE = 220;
	// svelte-ignore state_referenced_locally
	let text = $state(data.q);
	let input = $state<HTMLInputElement>();
	let timer = $state<ReturnType<typeof setTimeout>>();
	let retrying = $state(false);
	let recent = $state<string[]>([]);

	const typed = $derived(text.trim().slice(0, 100));
	const busy = $derived(
		timer !== undefined || retrying || navigating.to?.url.pathname === '/search'
	);
	// What the field says decides the view, so clearing it brings the start view back at once.
	const start = $derived(typed.length < 2);
	// Skeletons only when there is nothing to keep: while a search is refined, the current results stay until the new ones arrive.
	const loading = $derived(!start && (data.q.length < 2 || (busy && data.failed)));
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
		recent = loadRecent(owner());
		// Arriving to search: ready to type. On a touch screen, or back at results: leave the keyboard down.
		if (!data.q && matchMedia('(pointer: fine)').matches) input?.focus();
		return () => clearTimeout(timer);
	});
	// A link, Back or Forward changed the address: follow it. Our own `goto` must not, or a late answer would undo typing.
	// Words typed before the page's script had loaded are kept, and searched for.
	afterNavigate(({ type }) => {
		if (type === 'enter') {
			if (typed.length >= 2 && typed !== data.q) go();
		} else if (type !== 'goto') text = data.q;
	});

	function go() {
		clearTimeout(timer);
		timer = undefined;
		const q = typed.length < 2 ? '' : typed;
		if (q === data.q && !navigating.to) return void (data.failed && retry());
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

	async function retry() {
		retrying = true;
		await invalidate('app:search');
		retrying = false;
	}

	// A search is remembered once it is used: Enter, or opening something it found. Never while it is being typed.
	const owner = () => page.data.chatOwner ?? 'anon';
	function remember(q: string) {
		if (q.length >= 2) recent = addRecent(owner(), q);
	}
	const rememberOnUse: Attachment<HTMLElement> = (el) => {
		const used = (e: Event) => {
			if ((e.target as Element).closest('a, button')) remember(data.q);
		};
		el.addEventListener('click', used);
		return () => el.removeEventListener('click', used);
	};
	/** The pressed button goes away, so the focus moves to the next one, or to the field. */
	async function forget(q: string, i: number) {
		recent = removeRecent(owner(), q);
		await tick();
		const left = document.querySelectorAll<HTMLElement>('[data-forget]');
		(left[Math.min(i, left.length - 1)] ?? input)?.focus();
	}

	// Filters are links to the same search with one parameter changed, so they are shareable and work without JavaScript.
	function link(patch: Record<string, string | number | null>, q = data.q) {
		const next: Record<string, string | number | null | undefined> = {
			q,
			type: TYPE_PARAM[data.kind],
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

	const SIZES = '(min-width: 1024px) 18vw, (min-width: 768px) 23vw, (min-width: 540px) 30vw, 46vw';
	const chip =
		'inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-ink no-underline transition-colors duration-(--duration-fast) bg-ink/8 hover:bg-ink/15 aria-[current=true]:bg-ink aria-[current=true]:text-canvas';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

<SeoHead
	title={data.q ? `Search: ${data.q}` : 'Search'}
	description="Search MovieLoom by title, original title, director, cast or franchise."
	url={page.url.origin + '/search'}
/>

<Ambient
	src={(start ? data.trending : data.films)[0]?.backdropUrl ??
		(start ? data.trending : data.films)[0]?.posterUrl}
/>

{#snippet skeletons()}
	<div class="posters" aria-hidden="true">
		{#each { length: 10 }, i (i)}
			<div>
				<Skeleton shape="poster" />
				<Skeleton shape="line" class="mt-3 w-3/4!" />
				<Skeleton shape="line" class="mt-2 w-1/2!" />
			</div>
		{/each}
	</div>
{/snippet}

<!-- Preloading on hover would start a second search and cancel the one being typed. -->
<div class="page-x pt-6 pb-10 md:pt-10" data-sveltekit-preload-data="off">
	<div class="mx-auto max-w-[42rem] text-center">
		<h1 class="text-3xl">Find something to watch</h1>
		<form
			action="/search"
			method="GET"
			role="search"
			class="group relative mt-4 md:mt-5"
			onsubmit={(e) => {
				e.preventDefault();
				go();
				remember(typed);
				if (!matchMedia('(pointer: fine)').matches) input?.blur(); // the on-screen keyboard covers the results
			}}
		>
			<label for="search-q" class="sr-only">Search movies, TV shows, people, and franchises</label>
			<span
				class="pointer-events-none absolute inset-y-0 left-5 grid place-items-center text-ink-muted transition-colors duration-(--duration-fast) group-focus-within:text-accent-strong"
			>
				<Icon name="search" size={20} />
			</span>
			<input
				bind:this={input}
				bind:value={text}
				id="search-q"
				name="q"
				type="search"
				oninput={onInput}
				placeholder="Movies, TV shows, people, franchises..."
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				enterkeyhint="search"
				maxlength="100"
				class="h-13 w-full rounded-full bg-ink/10 pl-13 text-[1rem] font-medium text-ellipsis text-ink caret-accent-strong ring-1 ring-ink/14 transition-colors duration-(--duration-fast) ring-inset placeholder:text-ink-muted hover:bg-ink/13 focus:bg-ink/13 {text
					? 'pr-14'
					: 'pr-5'} [&::-webkit-search-cancel-button]:hidden"
			/>
			{#if text}
				<IconButton
					icon="close"
					label="Clear search"
					class="absolute! inset-y-0 right-1 my-auto bg-transparent!"
					onclick={clear}
				/>
			{/if}
			<button type="submit" class="sr-only">Search</button>
		</form>

		{#if start && recent.length}
			<section aria-label="Recent searches" class="mt-4">
				<ul class="flex flex-wrap justify-center gap-2">
					{#each recent as q, i (q)}
						<li
							class="flex max-w-full items-center rounded-full bg-ink/8 transition-colors duration-(--duration-fast) hover:bg-ink/13"
						>
							<a
								href="/search?q={encodeURIComponent(q)}"
								onclick={(e) => {
									if (e.metaKey || e.ctrlKey || e.shiftKey) return;
									text = q;
									remember(q);
								}}
								class="flex min-h-11 min-w-0 items-center rounded-l-full pl-4 text-sm font-semibold text-ink no-underline"
							>
								<span class="truncate">{q}</span>
							</a>
							<button
								type="button"
								data-forget
								aria-label="Remove {q} from recent searches"
								onclick={() => forget(q, i)}
								class="grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:text-ink"
							>
								<Icon name="close" size={14} />
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>

	{#if !start && !loading && (data.films.length || filtering || data.kind !== 'all')}
		<div class="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
			<ScopeTabs scope={data.kind} href={(s: MediaScope) => link({ type: TYPE_PARAM[s] })} stay />
			<nav aria-label="Sort" class="flex w-fit rounded-full bg-ink/8 sm:p-1">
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
					<nav
						aria-label="Genre"
						class="chip-row mt-1 sm:gap-1.5"
						{@attach centerCurrent(data.genre)}
					>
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
					<nav
						aria-label="Decade"
						class="chip-row sm:mt-1.5 sm:gap-1.5"
						{@attach centerCurrent(data.decade)}
					>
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
		{#if start || data.failed}{:else if loading}Searching{:else if nothing}Nothing found for {data.q}{:else}{data
				.films.length}{data.hasMore ? ' or more' : ''}
			{data.films.length === 1 && !data.hasMore ? 'title' : 'titles'} found for {data.q}{/if}
	</p>

	<!-- Dimmed only when an update is slow (the delay), so quick ones swap without a flicker. -->
	<div
		class="mt-7 [overflow-wrap:anywhere] transition-opacity duration-(--duration-base) {busy &&
		!start &&
		!loading
			? 'opacity-60 delay-400'
			: ''}"
		aria-busy={busy}
	>
		{#if start}
			{#if data.trending.length || data.q.length >= 2}
				<section aria-labelledby="trending-h">
					<h2 id="trending-h" class="mb-3.5 text-center text-xl">Trending Now</h2>
					{#if data.trending.length}
						<ul class="posters">
							{#each data.trending as film, i (film.id)}
								<li><FilmCard {film} priority={i < 5} defer={i >= 10} sizes={SIZES} /></li>
							{/each}
						</ul>
					{:else}
						{@render skeletons()}
					{/if}
				</section>
			{/if}
		{:else if loading}
			{@render skeletons()}
		{:else if data.failed}
			<ErrorState title="Search is not answering" description="Check your connection, then retry.">
				{#snippet actions()}
					<Button
						href={link({})}
						variant="primary"
						onclick={(e: MouseEvent) => {
							e.preventDefault();
							void retry();
						}}
					>
						Retry
					</Button>
				{/snippet}
			</ErrorState>
		{:else if nothing && !filtering && data.kind === 'all'}
			<EmptyState
				title="No matches for “{data.q}”"
				description="Try fewer words, the original title, or a director or actor. Or describe what you want and Ask MovieLoom will suggest some."
			>
				{#snippet actions()}
					<Button href="/ask" variant="primary">Ask MovieLoom</Button>
					<Button href="/discover">Discover titles</Button>
				{/snippet}
			</EmptyState>
			<LookupOffer title={data.q} />
		{:else}
			{#if data.franchises.length || data.series.length || data.people.length}
				<div class="mb-6 flex flex-wrap gap-x-10 gap-y-3" {@attach rememberOnUse}>
					{#if data.franchises.length || data.series.length}
						<section
							aria-labelledby="search-collections"
							class="flex max-w-full flex-wrap items-center gap-x-4 gap-y-2"
						>
							<h2 id="search-collections" class="text-base">Franchises</h2>
							<ul class="chip-row">
								{#each data.franchises as f (f.slug)}
									<li class="shrink-0">
										<a href="/franchises/{encodeURIComponent(f.slug)}" class={chip}>
											<Icon name="layers" size={16} />
											{f.name}
											<span class="font-medium text-ink-muted">
												{holdings(f)}
											</span>
										</a>
									</li>
								{/each}
								{#each series as s (s.id)}
									<li class="shrink-0">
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
							class="flex max-w-full flex-wrap items-center gap-x-4 gap-y-2"
						>
							<h2 id="search-people" class="text-base">People</h2>
							<ul class="chip-row">
								{#each data.people as person (person.id)}
									<li class="shrink-0">
										<a href="/search?q={encodeURIComponent(person.name)}" class={chip}>
											<Icon name="user" size={16} />
											{person.name}
											<span class="font-medium text-ink-muted">
												{person.films}
												{person.films === 1 ? 'title' : 'titles'}
											</span>
										</a>
									</li>
								{/each}
							</ul>
						</section>
					{/if}
				</div>
			{/if}

			<!-- A franchise can match by a name no film carries: then its link is the whole answer. -->
			{#if data.films.length || filtering || data.kind !== 'all'}
				<section aria-labelledby="search-films">
					<h2
						id="search-films"
						class={data.franchises.length || data.series.length || data.people.length
							? 'mb-3 text-base'
							: 'sr-only'}
					>
						{SCOPES.find((s) => s.scope === data.kind)?.scope === 'all'
							? 'Titles'
							: SCOPES.find((s) => s.scope === data.kind)?.label}
					</h2>
					{#if data.films.length}
						<ul class="posters" {@attach rememberOnUse}>
							{#if best && data.best}
								<li class="best group relative isolate flex overflow-hidden rounded-lg">
									<div class="absolute inset-0 -z-10">
										<!-- The wordless still: the title is set over it. -->
										<Poster
											film={{ ...best, cardUrl: null }}
											kind="backdrop"
											decorative
											priority
											sizes="(min-width: 1024px) 37vw, (min-width: 768px) 46vw, 92vw"
											class="size-full! rounded-none!"
										/>
									</div>
									<div class="hero-scrim absolute inset-0 -z-10"></div>
									<div class="mt-auto grid gap-2.5 p-5 md:p-7 xl:p-9">
										<h3 class="text-3xl [overflow-wrap:anywhere] xl:text-4xl">
											<a href={titleHref(best)} class="no-underline hover:underline">
												{best.title}
											</a>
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
											{#if best.kind === 'show'}<span>{runLabel(best) ?? 'TV show'}</span>{/if}
											{#each best.genres.slice(0, 2) as g (g)}<span>{genreLabel(g)}</span>{/each}
										</p>
										{#if data.best.overview}
											<p class="line-clamp-2 max-w-[52ch] text-sm text-ink-soft md:text-base">
												{data.best.overview}
											</p>
										{/if}
										<div class="mt-1.5 flex flex-wrap gap-2.5">
											{#if data.best.hasTrailer}
												<Button variant="primary" href="{titleHref(best)}#trailer">
													<Icon name="play" size={16} filled /> Watch trailer
												</Button>
											{/if}
											<Button
												variant={data.best.hasTrailer ? 'secondary' : 'primary'}
												class={data.best.hasTrailer ? 'backdrop-blur-md' : ''}
												href={titleHref(best)}
											>
												<Icon name="info" size={16} /> View details
											</Button>
										</div>
									</div>
								</li>
							{/if}
							{#each rest as film, i (film.id)}
								<li>
									<FilmCard {film} priority={i < 4} defer={i >= 10} sizes={SIZES} />
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-ink-muted">
							No {countOf(2, data.kind).slice(2)} match.
							<a
								href={link({ type: null, decade: null, genre: null })}
								class="font-semibold text-ink underline"
							>
								Show all results
							</a>
						</p>
					{/if}
				</section>
			{/if}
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
			{#if !data.strong && data.films.length && data.page === 1 && !filtering && data.kind !== 'show'}<LookupOffer
					title={data.q}
				/>{/if}
		{/if}
	</div>
</div>

<style>
	.posters {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1.5rem 0.875rem;
	}
	/* The best match takes two places: beside the posters it is as tall as they are. */
	.best {
		grid-column: span 2;
		min-height: 20rem;
	}
	@media (min-width: 33.75rem) {
		.posters {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	@media (min-width: 48rem) {
		.posters {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	@media (min-width: 64rem) {
		.posters {
			grid-template-columns: repeat(5, minmax(0, 1fr));
		}
	}
</style>
