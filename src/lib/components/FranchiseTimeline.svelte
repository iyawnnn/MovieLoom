<script lang="ts">
	import { isOut, seasonsLabel, TYPE_LABEL, type TimelineEntry } from '../franchise';
	import { titleHref } from '../media';
	import { watchedHere } from '../watched';
	import Icon from '../ui/Icon.svelte';
	import FilmCard from './FilmCard.svelte';
	import Poster from './Poster.svelte';
	import WatchedMark from './WatchedMark.svelte';

	// One stretch of a viewing order. wall: the films as posters, then the ones the catalog does not hold as short rows.
	// rows: every entry in its place as a short row, for a timeline that mixes films with series and shorts.
	let {
		items,
		layout = 'wall',
		numbers = new Map(),
		next = null,
		labels = new Map()
	}: {
		items: TimelineEntry[];
		layout?: 'wall' | 'rows';
		/** Entry position to its number in the order; an entry without one gets none. */
		numbers?: Map<number, number>;
		/** The entry to mark as the next one to watch. */
		next?: TimelineEntry | null;
		/** Entry position to the continuity it belongs to, where the page has not already said so. */
		labels?: Map<number, string>;
	} = $props();

	/** With what this tab has marked since the page loaded. */
	const seen = (e: TimelineEntry) => (e.film ? watchedHere.get(e.film.id) : undefined) ?? e.watched;
	const cards = $derived(layout === 'wall' ? items.filter((e) => e.film) : []);
	const rows = $derived(layout === 'wall' ? items.filter((e) => !e.film) : items);

	// A bare Wikidata id is not a title.
	const titleOf = (e: TimelineEntry) =>
		e.title.trim() && !/^Q\d+$/i.test(e.title.trim())
			? e.title
			: (e.film?.title ?? 'Title unknown');
	const day = (iso: string) =>
		new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
	const when = (e: TimelineEntry) =>
		isOut(e)
			? String(e.year ?? 'Year unknown')
			: e.releaseDate
				? `Coming ${day(e.releaseDate)}`
				: 'Coming soon';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic -->
{#snippet facts(e: TimelineEntry)}
	{#if e.seasons}<span class="font-semibold text-ink-soft">{seasonsLabel(e.seasons)}</span>{/if}
	{#if labels.get(e.position)}<span>{labels.get(e.position)}</span>{/if}
	{#if e.confidence === 'uncertain'}
		<span class="inline-flex items-center gap-1">
			<Icon name="alert" size={12} />Placement uncertain
		</span>
	{/if}
{/snippet}

{#snippet row(e: TimelineEntry)}
	{const n = $derived(numbers.get(e.position))}
	{const isNext = $derived(next?.position === e.position)}
	<li
		data-entry={e.position}
		class="relative flex min-h-14 min-w-0 items-center gap-3 rounded-md px-3 py-2 {e.film
			? 'bg-ink/8 transition-colors duration-(--duration-fast) hover:bg-ink/13'
			: 'bg-ink/4'} {isNext ? 'ring-2 ring-ink' : ''}"
	>
		{#if n !== undefined}
			<span class="w-6 shrink-0 text-right text-sm font-bold text-ink-muted tabular-nums">
				<span class="sr-only">Number </span>{n}
			</span>
		{/if}
		{#if e.film}
			<span class="w-9 shrink-0"><Poster film={e.film} decorative defer sizes="36px" /></span>
		{/if}
		<span class="grid min-w-0 gap-0.5">
			<span class="text-sm leading-snug font-semibold [overflow-wrap:anywhere] text-ink">
				{#if e.film}
					<a
						href={titleHref(e.film)}
						class="no-underline after:absolute after:inset-0 after:rounded-md"
					>
						{titleOf(e)}
					</a>
				{:else}
					{titleOf(e)}
				{/if}
			</span>
			<span class="flex flex-wrap gap-x-3 text-xs text-ink-muted">
				{#if isNext}<span class="font-bold text-ink">Next up</span>{/if}
				{#if layout === 'rows' && !(e.type === 'upcoming' && !isOut(e))}
					<span>
						{e.type === 'film' && !e.film ? 'Film, not in our catalog' : TYPE_LABEL[e.type]}
					</span>
				{/if}
				<span>{when(e)}</span>
				{@render facts(e)}
			</span>
		</span>
		{#if seen(e)}
			<span class="ml-auto shrink-0 text-ink">
				<Icon name="check" size={18} filled /><span class="sr-only">Watched</span>
			</span>
		{/if}
	</li>
{/snippet}

{#if cards.length}
	<ol
		class="grid grid-cols-2 gap-x-3.5 gap-y-6 min-[33.75rem]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 min-[110rem]:grid-cols-7"
	>
		{#each cards as e, i (e.position)}
			{const n = $derived(numbers.get(e.position))}
			{const isNext = $derived(next?.position === e.position)}
			<li class="group/entry relative min-w-0" data-entry={e.position}>
				<FilmCard
					film={{ ...e.film!, title: titleOf(e) }}
					wrap
					defer={i >= 6}
					sizes="(min-width: 1280px) 15vw, (min-width: 1024px) 18vw, (min-width: 768px) 23vw, (min-width: 540px) 31vw, 46vw"
				/>
				<!-- Over the poster only: the number, what is next, and a date for a film that is not out. -->
				<div
					class="pointer-events-none absolute inset-x-0 top-0 aspect-[2/3] rounded-md transition-transform duration-(--duration-base) ease-projector motion-safe:group-hover/entry:scale-[1.025] {isNext
						? 'ring-2 ring-ink ring-offset-2 ring-offset-canvas'
						: ''}"
				>
					{#if n !== undefined}
						<span
							class="absolute top-2 left-2 inline-flex h-7 min-w-7 items-center justify-center rounded-full px-2 text-xs font-bold tabular-nums {isNext
								? 'bg-ink text-canvas'
								: 'bg-canvas/80 text-ink ring-1 ring-ink/20'}"
						>
							<span class="sr-only">Number </span>{n}{#if isNext}<span class="ml-1.5">
									Next up
								</span>{/if}
						</span>
					{/if}
					{#if seen(e)}<WatchedMark />{/if}
					{#if !isOut(e)}
						<span
							class="absolute bottom-2 left-2 rounded-full bg-canvas/85 px-2.5 py-1 text-xs font-semibold text-ink ring-1 ring-ink/20"
						>
							{when(e)}
						</span>
					{/if}
				</div>
				{#if e.seasons || labels.get(e.position) || e.confidence === 'uncertain'}
					<p class="mt-1 grid gap-0.5 px-0.5 text-xs text-ink-muted">{@render facts(e)}</p>
				{/if}
			</li>
		{/each}
	</ol>
{/if}

{#if rows.length}
	{#if layout === 'wall'}
		<h3 class="mb-2.5 text-sm tracking-normal text-ink-muted {cards.length ? 'mt-7' : ''}">
			Not in our catalog
		</h3>
	{/if}
	<ol class="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
		{#each rows as e (e.position)}
			{@render row(e)}
		{/each}
	</ol>
{/if}
