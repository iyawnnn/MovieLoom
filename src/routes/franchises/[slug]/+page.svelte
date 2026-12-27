<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import Ambient from '#lib/components/Ambient.svelte';
	import ArtBackdrop from '#lib/components/ArtBackdrop.svelte';
	import FranchiseCard from '#lib/components/FranchiseCard.svelte';
	import FranchiseTimeline from '#lib/components/FranchiseTimeline.svelte';
	import Poster from '#lib/components/Poster.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
	import { quickViewClick } from '#lib/quickview.svelte.ts';
	import { arrange, nextUnwatched, progress, type ViewOrder } from '#lib/franchise.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const f = $derived(data.franchise);

	const hasStory = $derived(f.entries.some((e) => e.storyOrder !== null));
	const storyConts = $derived(
		f.continuities.filter((c) =>
			f.entries.some((e) => e.continuity === c.key && e.storyOrder !== null)
		)
	);
	const order = $derived<ViewOrder>(
		page.url.searchParams.get('order') === 'story' && hasStory ? 'story' : 'release'
	);
	const moviesOnly = $derived(page.url.searchParams.get('movies') === '1');
	const continuity = $derived(
		storyConts.find((c) => c.key === page.url.searchParams.get('continuity'))?.key ??
			storyConts[0]?.key ??
			null
	);
	const view = $derived(arrange(f.entries, { order, moviesOnly, continuity }));
	// Progress counts every film in the collection, whatever view is open; "next" follows the order on screen.
	const next = $derived(nextUnwatched([...view.items, ...view.unplaced]));
	const done = $derived(progress(f.entries.filter((e) => e.type === 'film')));
	const alternates = $derived(f.continuities.filter((c) => !c.canon).map((c) => c.key));
	const groupNames = $derived(Object.fromEntries(f.groups.map((g) => [g.key, g.name])));
	const continuityNames = $derived(
		f.continuities.length > 1 ? Object.fromEntries(f.continuities.map((c) => [c.key, c.name])) : {}
	);
	const current = $derived(f.continuities.find((c) => c.key === continuity) ?? null);

	// The collection's own artwork, else that of its most widely seen film.
	const known = $derived(
		f.entries
			.flatMap((e) => (e.film ? [e.film] : []))
			.sort(
				(a, b) =>
					Number(b.title.includes(f.name)) - Number(a.title.includes(f.name)) ||
					(b.rating?.votes ?? 0) - (a.rating?.votes ?? 0)
			)
	);
	const banner = $derived(f.backdropUrl ?? known.find((x) => x.backdropUrl)?.backdropUrl ?? null);
	// Another film than the banner's where there is one: its poster is often the same picture.
	const poster = $derived(
		f.posterUrl ??
			known.find((x) => x.posterUrl && x.backdropUrl !== banner)?.posterUrl ??
			known.find((x) => x.posterUrl)?.posterUrl ??
			null
	);
	const years = $derived(f.entries.flatMap((e) => (e.year === null ? [] : [e.year])));
	const span = $derived.by(() => {
		if (!years.length) return null;
		const [a, b] = [Math.min(...years), Math.max(...years)];
		return a === b ? String(a) : `${a}–${b}`;
	});
	const filmCount = $derived(f.entries.filter((e) => e.type === 'film').length);
	const upcoming = $derived(f.entries.filter((e) => e.type === 'upcoming').length);
	const extras = $derived(f.entries.length - filmCount - upcoming);
	const parents = $derived(f.related.filter((x) => x.direction === 'parent'));

	const link = (patch: Record<string, string | null>) => {
		const u = new SvelteURLSearchParams(page.url.searchParams.toString());
		for (const [k, v] of Object.entries(patch)) {
			if (v === null) u.delete(k);
			else u.set(k, v);
		}
		const q = u.toString();
		return q ? `?${q}` : page.url.pathname;
	};
	const seg =
		'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-ink-soft no-underline hover:bg-ink/10 aria-[current=true]:bg-ink aria-[current=true]:text-canvas';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; links are same-page query changes -->
<SeoHead
	title={f.name}
	description={f.description || `The ${f.name} films in release order.`}
	url={page.url.origin + '/franchises/' + encodeURIComponent(f.slug)}
	image={poster}
/>

<Ambient src={banner} />

<header class="page-x pt-1">
	<div class="hero-frame">
		<ArtBackdrop src={banner} seed={f.slug} sizes="(min-width: 640px) 92vw, 180vw" class="-z-20!" />
		<div class="hero-scrim absolute inset-0 -z-10"></div>
		<div
			class="grid min-h-80 items-end gap-9 px-5 pt-6 pb-6 sm:px-[3.4%] md:min-h-[clamp(24rem,32vw,36rem)] md:pb-9 {poster
				? 'md:grid-cols-[clamp(10rem,14vw,15rem)_minmax(0,1fr)]'
				: ''}"
		>
			{#if poster}
				<div class="hidden md:block">
					<Poster
						film={{ title: f.name, year: null, posterUrl: poster }}
						decorative
						sizes="15rem"
						class="shadow-pop"
					/>
				</div>
			{/if}
			<div class="grid gap-2.5">
				<a
					href="/franchises"
					class="inline-flex min-h-11 w-fit items-center text-sm text-ink/80 no-underline hover:text-ink"
				>
					‹ All franchises
				</a>
				<h1 class="text-display leading-[1.02] [overflow-wrap:anywhere]">
					{f.name}
				</h1>
				{#if f.description}
					<p class="line-clamp-5 max-w-[62ch] text-base text-ink-soft/90">{f.description}</p>
				{/if}
				<p class="flex flex-wrap gap-x-5 text-sm font-semibold text-ink">
					<span>
						{filmCount}
						{filmCount === 1 ? 'film' : 'films'}{#if upcoming}, {upcoming} upcoming{/if}{#if extras},
							{extras} series, specials and shorts{/if}
					</span>
					{#if span}<span>{span}</span>{/if}
				</p>
				{#if parents.length}
					<p class="flex flex-wrap items-center gap-x-4 text-sm text-ink/80">
						Part of
						{#each parents as r (r.slug)}<a
								href="/franchises/{r.slug}"
								class="inline-flex min-h-11 items-center font-semibold text-ink underline"
							>
								{r.name}
							</a>{/each}
					</p>
				{/if}
			</div>
		</div>
	</div>
</header>

<div class="page-x grid gap-6 py-6 md:py-8">
	{#if hasStory || extras}
		<section aria-label="Viewing options" class="grid gap-4" data-sveltekit-reset="false">
			<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
				{#if hasStory}
					<nav aria-label="Viewing order" class="flex w-fit gap-0.5 rounded-full bg-ink/8 p-1">
						<a
							href={link({ order: null })}
							aria-current={order === 'release' ? 'true' : undefined}
							class={seg}
						>
							Release order
						</a>
						<a
							href={link({ order: 'story' })}
							aria-current={order === 'story' ? 'true' : undefined}
							class={seg}
						>
							Story order
						</a>
					</nav>
				{/if}
				{#if extras}
					<nav aria-label="What to show" class="flex w-fit gap-0.5 rounded-full bg-ink/8 p-1">
						<a
							href={link({ movies: null })}
							aria-current={moviesOnly ? undefined : 'true'}
							class={seg}
						>
							Complete timeline
						</a>
						<a
							href={link({ movies: '1' })}
							aria-current={moviesOnly ? 'true' : undefined}
							class={seg}
						>
							Movies only
						</a>
					</nav>
				{/if}
			</div>

			{#if order === 'story' && storyConts.length > 1}
				<div class="grid max-w-3xl gap-3">
					<nav aria-label="Timeline" class="flex flex-wrap items-center gap-2">
						<span class="text-sm font-semibold text-ink-muted">Timeline</span>
						{#each storyConts as c (c.key)}
							<a
								href={link({ continuity: c.key })}
								aria-current={continuity === c.key ? 'true' : undefined}
								class={seg}
							>
								{c.name}
							</a>
						{/each}
					</nav>
					{#if current}
						<p class="rounded-md bg-ink/6 px-3.5 py-2.5 text-sm text-ink-soft">
							{current.explanation}
							{#if !current.canon}Not part of the main canon.{/if}
						</p>
					{/if}
				</div>
			{/if}
		</section>
	{/if}

	{#if f.personal && done}
		<section
			class="grid gap-4 rounded-lg bg-ink/6 p-5 sm:grid-cols-[1fr_auto] sm:items-center"
			data-testid="progress"
			aria-label="Your progress"
		>
			<div class="grid gap-2">
				<p class="font-bold">{done.watched} of {done.total} films watched.</p>
				<div
					role="progressbar"
					aria-label="Films watched"
					aria-valuemin="0"
					aria-valuemax={done.total}
					aria-valuenow={done.watched}
					class="h-1.5 max-w-md overflow-hidden rounded-full bg-ink/12"
				>
					<div
						class="h-full rounded-full bg-accent"
						style:width="{Math.round((done.watched / done.total) * 100)}%"
					></div>
				</div>
				{#if done.watched === done.total}<p class="text-sm text-ink-muted">
						You have watched them all.
					</p>{/if}
			</div>
			{#if next?.film}
				<div class="flex items-center gap-3">
					<div class="w-12 shrink-0"><Poster film={next.film} sizes="48px" /></div>
					<div class="grid gap-1">
						<p class="text-xs text-ink-muted">Next up</p>
						<a
							href="/film/{next.film.id}"
							onclick={(ev) => quickViewClick(ev, next.film!.id)}
							class="font-bold [overflow-wrap:anywhere] text-ink underline"
						>
							{next.film.title}
						</a>
					</div>
				</div>
			{/if}
		</section>
	{:else if !f.personal}
		<p class="text-sm text-ink-muted">
			<a href="/login" class="py-3 text-ink underline">Sign in</a> to track what you have watched and
			see what is next.
		</p>
	{/if}

	{#if [...view.items, ...view.unplaced].some((e) => e.confidence === 'uncertain')}
		<p class="max-w-3xl text-sm text-ink-muted">
			A dashed outline marks an entry whose place no source fixes.
		</p>
	{/if}
	<div class="min-w-0">
		{#if !hasStory}<h2 class="mb-4 text-xl">In release order</h2>{/if}
		{#if view.items.length === 0}
			<p class="text-ink-muted">Nothing in this view.</p>
		{:else}
			<FranchiseTimeline
				items={view.items}
				numbered={order === 'story' && !moviesOnly ? 'story' : 'index'}
				groups={order === 'release' ? groupNames : {}}
				{next}
				{continuityNames}
				{alternates}
			/>
		{/if}
		{#if view.unplaced.length}
			<h2 class="mt-10 text-xl">No sourced story place</h2>
			<p class="mb-4 text-sm text-ink-muted">
				Listed after the numbered entries, without a number.
			</p>
			<FranchiseTimeline
				items={view.unplaced}
				numbered="none"
				groups={groupNames}
				{continuityNames}
			/>
		{/if}
	</div>

	{#if data.parts.length}
		<section aria-labelledby="parts-h">
			<h2 id="parts-h" class="mb-4 text-xl">Collections inside {f.name}</h2>
			<ul
				class="grid grid-cols-2 gap-x-3.5 gap-y-7 min-[30rem]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8"
			>
				{#each data.parts as p (p.slug)}
					<li class="min-w-0">
						<FranchiseCard
							franchise={p}
							variant="poster"
							level="h3"
							defer
							sizes="(min-width: 1024px) 15vw, (min-width: 640px) 23vw, 46vw"
						/>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<details class="max-w-3xl pt-2">
		<summary class="flex min-h-11 items-center text-lg"> How these orders are built </summary>
		<div class="grid gap-5 pb-4 text-sm text-ink-muted">
			{#if f.orderNote}<p class="max-w-prose">{f.orderNote}</p>{/if}
			{#if f.verifiedOn}<p>Last verified {f.verifiedOn}.</p>{/if}
			{#if f.continuities.length}
				<dl class="grid gap-3">
					{#each f.continuities as c (c.key)}
						<div>
							<dt class="font-semibold text-ink">
								{c.name}{c.canon ? '' : ' (not part of the main canon)'}
							</dt>
							<dd>{c.explanation}</dd>
						</div>
					{/each}
				</dl>
			{/if}
			<div>
				<h2 class="font-semibold text-ink">Sources</h2>
				<ul class="mt-1 grid gap-1">
					{#each f.sources as s (s.id)}
						<li>
							<a
								href={s.url}
								rel="noopener noreferrer"
								class="inline-flex min-h-11 items-center underline"
							>
								{s.title}
							</a>
							({s.publisher}, read {s.accessed})
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</details>
</div>
