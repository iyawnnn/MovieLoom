<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import ArtBackdrop from '#lib/components/ArtBackdrop.svelte';
	import FranchiseTimeline from '#lib/components/FranchiseTimeline.svelte';
	import Poster from '#lib/components/Poster.svelte';
	import SeoHead from '#lib/components/SeoHead.svelte';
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

	// Banner artwork and facts come from the member films themselves.
	const filmEntries = $derived(f.entries.filter((e) => e.film));
	const banner = $derived(filmEntries.find((e) => e.film?.backdropUrl)?.film?.backdropUrl ?? null);
	const years = $derived(f.entries.flatMap((e) => (e.year === null ? [] : [e.year])));
	const span = $derived(years.length ? `${Math.min(...years)}–${Math.max(...years)}` : null);
	const filmCount = $derived(f.entries.filter((e) => e.type === 'film').length);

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
		'inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-ink no-underline hover:bg-raised aria-[current=true]:bg-accent-deep aria-[current=true]:text-accent-ink';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; links are same-page query changes -->
<SeoHead
	title={f.name}
	description={f.description}
	url={page.url.origin + '/franchises/' + encodeURIComponent(f.slug)}
/>

<header class="relative isolate overflow-hidden border-b border-line">
	<ArtBackdrop src={banner} seed={f.slug} />
	<div class="banner-scrim absolute inset-0 -z-10"></div>
	<div class="page-x grid min-h-72 content-end gap-3 pt-6 pb-8 md:min-h-96 md:pb-10">
		<a
			href="/franchises"
			class="inline-flex min-h-11 w-fit items-center text-sm text-ink/80 no-underline hover:text-ink"
		>
			‹ All franchises
		</a>
		<p
			class="w-fit rounded-full px-2.5 py-0.5 text-xs font-bold {f.kind === 'universe'
				? 'bg-accent-deep text-accent-ink'
				: 'border border-line-strong bg-canvas/70 text-ink'}"
		>
			{f.kind === 'universe' ? 'Universe' : 'Franchise'}
		</p>
		<h1
			class="text-[clamp(2rem,1.2rem+3.6vw,3.75rem)] leading-none font-bold tracking-tight [overflow-wrap:anywhere]"
		>
			{f.name}
		</h1>
		<p class="max-w-[62ch] text-base text-ink/90 md:text-lg">{f.description}</p>
		<p class="flex flex-wrap gap-x-5 text-sm font-semibold text-ink">
			<span>
				{filmCount}
				{filmCount === 1 ? 'film' : 'films'}{#if f.entries.length > filmCount}, {f.entries.length -
						filmCount} more entries{/if}
			</span>
			{#if span}<span>{span}</span>{/if}
		</p>
		{#if f.related.length}
			<p class="text-sm text-ink/80">
				Related:
				{#each f.related as r, i (r.slug)}{i ? ', ' : ''}<a
						href="/franchises/{r.slug}"
						class="text-ink underline"
					>
						{r.name}
					</a>{/each}
			</p>
		{/if}
	</div>
</header>

<div class="page-x grid gap-6 py-6 md:py-8">
	<section
		aria-label="Viewing options"
		class="grid gap-4"
		data-sveltekit-noscroll
		data-sveltekit-keepfocus
	>
		<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
			<nav
				aria-label="Viewing order"
				class="flex w-fit gap-1 rounded-full border border-line-strong bg-surface p-1"
			>
				<a
					href={link({ order: null })}
					aria-current={order === 'release' ? 'true' : undefined}
					class={seg}
				>
					Release order
				</a>
				{#if hasStory}
					<a
						href={link({ order: 'story' })}
						aria-current={order === 'story' ? 'true' : undefined}
						class={seg}
					>
						Story order
					</a>
				{/if}
			</nav>
			<nav
				aria-label="What to show"
				class="flex w-fit gap-1 rounded-full border border-line-strong bg-surface p-1"
			>
				<a href={link({ movies: null })} aria-current={moviesOnly ? undefined : 'true'} class={seg}>
					Complete timeline
				</a>
				<a href={link({ movies: '1' })} aria-current={moviesOnly ? 'true' : undefined} class={seg}>
					Movies only
				</a>
			</nav>
		</div>

		{#if order === 'story' && storyConts.length > 1}
			<div class="grid max-w-3xl gap-3">
				<nav aria-label="Timeline" class="flex flex-wrap items-center gap-2">
					<span class="text-sm font-semibold text-ink-muted">Timeline</span>
					{#each storyConts as c (c.key)}
						<a
							href={link({ continuity: c.key })}
							aria-current={continuity === c.key ? 'true' : undefined}
							class="inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 text-sm font-semibold text-ink no-underline hover:bg-raised aria-[current=true]:border-accent-deep aria-[current=true]:bg-accent-deep aria-[current=true]:text-accent-ink"
						>
							{c.name}
						</a>
					{/each}
				</nav>
				{#if current}
					<p class="border-l-2 border-accent-deep pl-3 text-sm text-ink-muted">
						{current.explanation}
						{#if !current.canon}Not part of the main canon.{/if}
					</p>
				{/if}
			</div>
		{/if}
	</section>

	{#if f.personal && done}
		<section
			class="grid gap-4 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[1fr_auto] sm:items-center md:p-5"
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
					class="h-2 max-w-md overflow-hidden rounded-full bg-raised"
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
			<a href="/login" class="text-ink underline">Sign in</a> to track what you have watched and see what
			is next.
		</p>
	{/if}

	<div>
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
			<h2 class="mt-10 text-xl font-bold">No sourced story place</h2>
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

	<details class="max-w-3xl border-t border-line pt-2">
		<summary class="flex min-h-11 items-center text-lg font-bold">
			How these orders are built
		</summary>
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
							<a href={s.url} rel="noopener noreferrer" class="underline">{s.title}</a>
							({s.publisher}, read {s.accessed})
						</li>
					{/each}
				</ul>
			</div>
		</div>
	</details>
</div>

<style>
	.banner-scrim {
		background:
			linear-gradient(to top, #0a0a0a 4%, rgb(10 10 10 / 0.6) 50%, rgb(10 10 10 / 0.35)),
			linear-gradient(to right, rgb(10 10 10 / 0.7), transparent 70%);
	}
</style>
