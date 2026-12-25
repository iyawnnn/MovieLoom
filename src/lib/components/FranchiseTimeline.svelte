<script lang="ts">
	import { TYPE_LABEL, type TimelineEntry } from '../franchise';
	import Poster from './Poster.svelte';
	import Icon from '../ui/Icon.svelte';

	// One viewing order as a poster wall. A number is shown only when the view gives one: release order is counted
	// from dates, story order shows the sourced position. Entries the catalog does not hold keep their place, unlinked.
	let {
		items,
		numbered = 'index',
		groups = {},
		next = null,
		continuityNames = {},
		alternates = []
	}: {
		items: TimelineEntry[];
		numbered?: 'index' | 'story' | 'none';
		/** Group key to display name; a heading appears where the group changes. */
		groups?: Record<string, string>;
		/** The entry to highlight as the next one to watch. */
		next?: TimelineEntry | null;
		/** Continuity key to name; entries of a continuity are labelled when this is given. */
		continuityNames?: Record<string, string>;
		/** Continuity keys that are not part of the main canon: entries get a visible label. */
		alternates?: string[];
	} = $props();

	// A heading appears when the group differs from the last entry that had one (shorts and series often carry none).
	// No names given (story order, where groups would repeat): no headings, rather than raw keys.
	const hasGroups = $derived(Object.keys(groups).length > 0);
	const headings = $derived.by(() => {
		let last: string | null = null;
		return items.map((e) => {
			if (!hasGroups || !e.group || e.group === last) return null;
			last = e.group;
			return groups[e.group] ?? e.group;
		});
	});
	const number = (e: TimelineEntry, i: number) =>
		numbered === 'story' ? e.storyOrder : numbered === 'index' ? i + 1 : null;
	const rows = $derived(
		items.map((e, i) => ({
			e,
			i,
			n: number(e, i),
			isNext: next?.position === e.position,
			heading: headings[i]
		}))
	);
	const badge =
		'absolute grid min-w-7 place-items-center rounded-full border border-line-strong bg-canvas/90 px-1.5 text-xs font-bold text-ink backdrop-blur-sm';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic -->
<ol
	class="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7"
>
	{#each rows as { e, i, n, isNext, heading } (e.position)}
		{#if heading}
			<li
				role="presentation"
				class="col-span-full mt-4 list-none border-b border-accent-deep pb-1.5 text-lg font-bold text-ink first:mt-0"
			>
				{heading}
			</li>
		{/if}
		<li class="grid min-w-0 content-start gap-2" data-entry={e.position}>
			<div
				class="relative rounded-md {isNext
					? 'ring-2 ring-accent ring-offset-2 ring-offset-canvas'
					: ''}"
			>
				{#if e.film}
					<a
						href="/film/{e.film.id}"
						aria-label="{e.title}{e.year ? `, ${e.year}` : ''}"
						class="block rounded-md no-underline transition-transform duration-(--duration-base) hover:-translate-y-0.5"
					>
						<Poster film={e.film} defer={i >= 8} sizes="(min-width: 1280px) 10rem, 30vw" />
					</a>
				{:else}
					<div
						class="grid aspect-[2/3] w-full content-between rounded-md border border-dashed border-line-strong p-2.5 text-left"
					>
						<span class="text-ink-muted"><Icon name="film" size={20} /></span>
						<span class="grid gap-0.5">
							<span class="text-sm leading-tight font-bold [overflow-wrap:anywhere] text-ink">
								{e.title}
							</span>
							<span class="text-xs text-ink-muted">
								{e.type === 'film'
									? 'Not in the catalog'
									: `${TYPE_LABEL[e.type]}, not in the catalog`}
							</span>
						</span>
					</div>
				{/if}
				{#if n !== null}
					<span class="{badge} top-1.5 left-1.5 h-7"><span class="sr-only">Step </span>{n}</span>
				{/if}
				{#if e.watched}
					<span
						class="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-accent-deep text-accent-ink"
					>
						<Icon name="check" size={16} /><span class="sr-only">Watched</span>
					</span>
				{/if}
				{#if e.type !== 'film' && e.film}
					<span class="{badge} bottom-1.5 left-1.5 h-6 text-ink-muted">{TYPE_LABEL[e.type]}</span>
				{/if}
			</div>
			<div class="min-w-0">
				{#if isNext}<p class="text-xs font-bold text-accent-strong">Next up</p>{/if}
				<p class="text-sm leading-snug font-semibold [overflow-wrap:anywhere] text-ink">
					{e.title}
				</p>
				<p class="text-xs text-ink-muted">
					{e.year ?? 'Year unknown'}{#if e.film?.mature}, Mature{/if}
				</p>
				{#if e.continuity && alternates.includes(e.continuity)}
					<p class="mt-1 w-fit rounded-sm border border-line-strong px-1.5 text-xs text-ink">
						Alternate continuity
					</p>
				{/if}
				{#if e.continuity && continuityNames[e.continuity]}
					<p class="mt-0.5 text-xs text-ink-muted">{continuityNames[e.continuity]}</p>
				{/if}
				{#if e.confidence === 'uncertain' || e.note}
					<p class="mt-0.5 text-xs text-ink-muted">
						{#if e.confidence === 'uncertain'}Order uncertain.
						{/if}{e.note ?? ''}
					</p>
				{/if}
			</div>
		</li>
	{/each}
</ol>
