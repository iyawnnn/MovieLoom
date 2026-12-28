<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import FranchiseCard from '#lib/components/FranchiseCard.svelte';
	import FranchiseHero from '#lib/components/FranchiseHero.svelte';
	import FranchiseTimeline from '#lib/components/FranchiseTimeline.svelte';
	import OrderSources from '#lib/components/OrderSources.svelte';
	import PartPicker from '#lib/components/PartPicker.svelte';
	import Poster from '#lib/components/Poster.svelte';
	import Rail from '#lib/components/Rail.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import {
		arrange,
		isMovie,
		isOut,
		nextUnwatched,
		progress,
		seasonsLabel,
		sectionsOf,
		storyContinuities,
		viewsOf,
		type Show,
		yearSpan
	} from '#lib/franchise.ts';
	import { titleHref } from '#lib/media.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const f = $derived(data.franchise);
	const param = (k: string) => page.url.searchParams.get(k);

	// What to show: movies, movies and TV shows, or every entry where the source also lists specials or shorts.
	const VIEW: Record<Show, string> = {
		movies: 'Movies only',
		titles: 'Movies and TV',
		all: 'Complete timeline'
	};
	const views = $derived(viewsOf(f.entries));
	const view = $derived(views.find((v) => v === param('show')) ?? views[0] ?? 'movies');
	const complete = $derived(view === 'all');
	const movies = $derived(f.entries.filter(isMovie));
	const shows = $derived(
		new Set(f.entries.flatMap((e) => (e.type === 'tv' ? [e.film?.id ?? e.title] : []))).size
	);
	const others = $derived(
		f.entries.filter((e) => e.type === 'special' || e.type === 'short').length
	);
	const noun = $derived(view === 'movies' ? 'movie' : movies.length ? 'title' : 'TV show');
	const release = $derived(
		arrange(f.entries, { order: 'release', show: view, continuity: null }).items
	);

	// Which part: phases, eras or separate continuities. In a long collection whose parts follow one another, one opens at a
	// time, at the next film to watch; all others start as one list, so the real release order is what a visitor sees first.
	const sections = $derived(sectionsOf(f, release));
	const oneByOne = $derived(!!sections?.inSequence && release.length > 12);
	const part = $derived.by(() => {
		if (!sections) return null;
		const asked = param('part');
		if (asked === 'all') return null;
		const found = sections.list.find((s) => s.key === asked);
		if (found || !oneByOne) return found ?? null;
		const next = nextUnwatched(release);
		return sections.list.find((s) => next && s.items.includes(next)) ?? sections.list[0];
	});

	// Story order is offered only where a source gives one that differs from release order. Separate continuities have
	// separate stories, so there it belongs to the open one.
	const story = $derived.by(() => {
		const keys = storyContinuities(release);
		return (sections?.by === 'continuity' ? keys.find((k) => k === part?.key) : keys[0]) ?? null;
	});
	const inStory = $derived(story !== null && param('order') === 'story');
	const placed = $derived(
		arrange(release, { order: 'story', show: 'all', continuity: story }).items
	);
	// Phases follow release order; a story order across them is one list.
	const open = $derived(inStory && sections?.by !== 'continuity' ? null : part);
	const scope = $derived(open?.items ?? release);
	const items = $derived(inStory ? placed : scope);
	const unplaced = $derived(inStory ? scope.filter((e) => !placed.includes(e)) : []);

	const numbers = $derived.by(() => {
		// A phase keeps its place in the whole order; a continuity counts its own films.
		const from = inStory || !sections?.inSequence ? items : release;
		const list = from.filter((e) => isOut(e));
		return new Map(
			list.map((e, i) => [e.position, inStory && complete ? (e.storyOrder ?? i + 1) : i + 1])
		);
	});
	// The continuity is named on a card only when neither the open part nor the rest of the list already says it.
	const labels = $derived.by(() => {
		const names = new Map(f.continuities.map((c) => [c.key, c.name]));
		if (names.size < 2 || (open && sections?.by === 'continuity')) return new Map<number, string>();
		const size = (k: string) => f.entries.filter((e) => e.continuity === k).length;
		const main = [...names.keys()].sort((a, b) => size(b) - size(a))[0];
		return new Map(
			f.entries.flatMap((e) =>
				e.continuity && !(sections?.by === 'group' && e.continuity === main)
					? [[e.position, names.get(e.continuity) ?? ''] as const]
					: []
			)
		);
	});

	// Progress counts every released film we hold; "next" stays in the part and order on screen while it has one left.
	const done = $derived(f.personal ? progress(release) : null);
	const next = $derived(nextUnwatched([...items, ...unplaced]) ?? nextUnwatched(release));
	const percent = (p: { watched: number; total: number }) =>
		Math.round((p.watched / p.total) * 100);

	const heading = $derived(open?.name ?? (inStory ? 'In story order' : 'In release order'));
	const openDone = $derived(open && f.personal ? progress(open.items) : null);
	const openNote = $derived(
		sections?.by === 'continuity' ? f.continuities.find((c) => c.key === open?.key) : undefined
	);

	// The collection's own artwork, then that of its most widely seen films.
	const known = $derived(
		f.entries
			.flatMap((e) => (e.film ? [e.film] : []))
			.sort(
				(a, b) =>
					Number(b.title.includes(f.name)) - Number(a.title.includes(f.name)) ||
					(b.rating?.votes ?? 0) - (a.rating?.votes ?? 0)
			)
	);
	const stills = $derived([
		...new Set([f.backdropUrl, ...known.map((x) => x.backdropUrl)].filter((s) => s !== null))
	]);
	const poster = $derived(f.posterUrl ?? known.find((x) => x.posterUrl)?.posterUrl ?? null);

	const upcoming = $derived(movies.filter((e) => !isOut(e)).length);
	const coming = $derived(items.filter((e) => !isOut(e)).length);
	const parents = $derived(f.related.filter((x) => x.direction === 'parent'));
	const count = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

	const link = (patch: Record<string, string | null>) => {
		const u = new SvelteURLSearchParams(page.url.searchParams.toString());
		for (const [k, v] of Object.entries(patch)) {
			if (v === null) u.delete(k);
			else u.set(k, v);
		}
		const q = u.toString();
		return q ? `?${q}` : page.url.pathname;
	};
	const tabs = $derived(
		sections
			? oneByOne
				? [...sections.list, { key: 'all', name: 'All', items: release }]
				: [{ key: 'all', name: 'All', items: release }, ...sections.list]
			: []
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; links are same-page query changes -->
<SeoHead
	title={f.name}
	description={f.description || `${f.name} in release order.`}
	url={page.url.origin + '/franchises/' + encodeURIComponent(f.slug)}
	image={poster}
/>

{#snippet segments(label: string, options: { name: string; href: string; on: boolean }[])}
	<nav aria-label={label} class="flex w-fit rounded-full bg-ink/8 ring-1 ring-ink/8 ring-inset">
		{#each options as o (o.name)}
			<a
				href={o.href}
				aria-current={o.on ? 'true' : undefined}
				data-sveltekit-reset="false"
				data-sveltekit-replacestate
				class="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap text-ink-soft no-underline transition-colors duration-(--duration-fast) hover:bg-ink/10 hover:text-ink aria-[current=true]:bg-ink aria-[current=true]:text-canvas max-sm:px-3 max-[23rem]:px-2.5"
			>
				{o.name}
			</a>
		{/each}
	</nav>
{/snippet}

{#snippet bar(p: { watched: number; total: number }, label: string)}
	<div
		role="progressbar"
		aria-label={label}
		aria-valuemin="0"
		aria-valuemax={p.total}
		aria-valuenow={p.watched}
		class="h-1.5 overflow-hidden rounded-full bg-ink/18"
	>
		<div class="h-full rounded-full bg-accent" style:width="{percent(p)}%"></div>
	</div>
{/snippet}

<FranchiseHero name={f.name} {stills} {poster}>
	<nav aria-label="Breadcrumb" class="flex flex-wrap gap-x-5 text-sm text-ink/80">
		<a href="/franchises" class="inline-flex min-h-11 items-center no-underline hover:text-ink">
			‹ All franchises
		</a>
		{#each parents as r (r.slug)}
			<a
				href="/franchises/{r.slug}"
				class="inline-flex min-h-11 items-center gap-1 no-underline hover:text-ink"
			>
				Part of <span class="font-semibold text-ink underline">{r.name}</span>
			</a>
		{/each}
	</nav>
	<h1 class="text-display leading-[1.02] [overflow-wrap:anywhere]">{f.name}</h1>
	<p class="flex flex-wrap gap-x-5 gap-y-1 text-sm font-semibold text-ink">
		{#if movies.length}<span>{count(movies.length - upcoming, 'movie')}</span>{/if}
		{#if upcoming}<span>{upcoming} upcoming</span>{/if}
		{#if shows}<span>{count(shows, 'TV show')}</span>{/if}
		{#if others}<span>{others} specials and shorts</span>{/if}
		<span>{yearSpan(f.entries)}</span>
	</p>
	{#if f.description}
		<p class="line-clamp-4 max-w-[62ch] text-base leading-relaxed text-ink-soft/90">
			{f.description}
		</p>
	{/if}
	{#if !f.personal}
		<p class="text-sm text-ink-soft/80">
			<a
				href="/login?next={encodeURIComponent(page.url.pathname)}"
				class="inline-flex min-h-11 items-center font-semibold text-ink underline"
			>
				Sign in
			</a> to track what you have watched.
		</p>
	{/if}
	{#snippet aside()}
		{#if done}
			<section
				aria-label="Your progress"
				data-testid="progress"
				class="grid w-full max-w-md gap-3 rounded-lg bg-canvas/60 p-4 ring-1 ring-ink/10 backdrop-blur-xl ring-inset lg:w-88"
			>
				<p class="flex items-baseline justify-between gap-4 text-sm">
					<span class="font-semibold">{done.watched} of {count(done.total, noun)} watched</span>
					<span class="text-ink-muted tabular-nums">{percent(done)}%</span>
				</p>
				{@render bar(done, 'Titles watched')}
				{#if next?.film}
					<a
						href={titleHref(next.film)}
						class="group/next flex items-center gap-3 rounded-md no-underline"
					>
						<span class="w-28 shrink-0">
							<Poster film={next.film} kind="backdrop" decorative sizes="112px" />
						</span>
						<span class="grid min-w-0 gap-0.5">
							<span class="text-xs text-ink-muted">
								Next up in {inStory ? 'story' : 'release'} order
							</span>
							<span
								class="line-clamp-2 text-sm leading-snug font-semibold underline-offset-4 group-hover/next:underline"
							>
								{next.title}{#if next.seasons}, {seasonsLabel(next.seasons)?.toLowerCase()}{/if}
							</span>
						</span>
					</a>
				{:else}
					<p class="text-sm text-ink-muted">You have watched them all.</p>
				{/if}
			</section>
		{/if}
	{/snippet}
</FranchiseHero>

<div class="page-x grid gap-6 pt-1 pb-6">
	{#if story || views.length > 1}
		<div class="flex flex-wrap items-center gap-x-8 gap-y-3">
			{#if story}
				<div class="flex items-center">
					<span class="text-sm text-ink-muted" aria-hidden="true">Order</span>
					<OrderSources franchise={f} />
					{@render segments('Viewing order', [
						{ name: 'Release', href: link({ order: null }), on: !inStory },
						{ name: 'Story', href: link({ order: 'story' }), on: inStory }
					])}
				</div>
			{/if}
			{#if views.length > 1}
				<div class="flex max-w-full items-center gap-3 max-sm:gap-2">
					<span class="text-sm text-ink-muted max-sm:hidden" aria-hidden="true">Show</span>
					{@render segments(
						'What to show',
						views.map((v, i) => ({
							name: VIEW[v],
							href: link({ show: i ? v : null }),
							on: v === view
						}))
					)}
				</div>
			{/if}
		</div>
	{/if}

	{#if sections && (!inStory || sections.by === 'continuity')}
		<PartPicker
			label={sections.by === 'continuity' ? 'Browse by continuity' : 'Browse by part'}
			current={open?.key ?? 'all'}
			parts={tabs.map((t) => ({
				key: t.key,
				name: t.name,
				href: link({ part: t.key, order: null }),
				years: yearSpan(t.items),
				progress: f.personal ? progress(t.items) : null
			}))}
		/>
	{/if}

	<section aria-labelledby="order-h" class="grid min-w-0 gap-4">
		<header class="grid gap-1.5">
			<div class="flex flex-wrap items-center gap-x-4 gap-y-1">
				<div class="flex items-center">
					<h2 id="order-h" class="text-xl">{heading}</h2>
					<!-- Beside the Order switch where there is one. The margin keeps the touch area out of the row height. -->
					{#if !story}<div class="-my-2.5"><OrderSources franchise={f} /></div>{/if}
				</div>
				<p class="text-sm text-ink-muted">
					{count(items.length - coming, noun)}{#if coming}, {coming} upcoming{/if}{#if openDone?.watched},
						{openDone.watched}
						of {openDone.total} watched{/if}
				</p>
			</div>
			{#if openNote}
				<p class="max-w-[75ch] text-sm text-ink-muted">
					{openNote.explanation}
					{#if !openNote.canon}Not part of the main canon.{/if}
				</p>
			{/if}
			{#if complete && others}
				<p class="max-w-[75ch] text-sm text-ink-muted">
					Specials and shorts hold their place here; our catalog does not have them.
				</p>
			{/if}
		</header>
		<div class="min-w-0">
			<FranchiseTimeline {items} layout={complete ? 'rows' : 'wall'} {numbers} {next} {labels} />
		</div>
	</section>

	{#if unplaced.length}
		<section aria-labelledby="unplaced-h" class="grid gap-4">
			<header class="grid gap-1.5">
				<h2 id="unplaced-h" class="text-xl">Outside the story order</h2>
				<p class="text-sm text-ink-muted">No source gives these a place in it.</p>
			</header>
			<div class="min-w-0">
				<FranchiseTimeline items={unplaced} layout={complete ? 'rows' : 'wall'} {next} {labels} />
			</div>
		</section>
	{/if}
</div>

{#if data.parts.length}
	<Rail title="Explore collections">
		{#each data.parts as p (p.slug)}
			<li class="w-[clamp(8.5rem,14vw,13rem)] shrink-0 snap-start">
				<FranchiseCard
					franchise={p}
					variant="poster"
					level="h3"
					defer
					sizes="(min-width: 1024px) 14vw, 8.5rem"
				/>
			</li>
		{/each}
	</Rail>
{/if}
