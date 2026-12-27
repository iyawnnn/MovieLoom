<script lang="ts">
	import { TYPE_LABEL, type TimelineEntry } from '../franchise';
	import Poster from './Poster.svelte';
	import WatchedMark from './WatchedMark.svelte';
	import Icon from '../ui/Icon.svelte';
	import { quickViewClick } from '../quickview.svelte.ts';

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
	// With groups (phases), each group is a collapsible section with a jump bar; the first and the one holding the
	// next film start open. Without groups it is one plain list.
	const sections = $derived.by(() => {
		const out: { id: string; title: string | null; rows: typeof rows }[] = [];
		for (const r of rows) {
			if (r.heading || out.length === 0)
				out.push({
					id: `phase-${out.length + 1}`,
					title: r.heading ?? (hasGroups ? 'Other entries' : null),
					rows: []
				});
			out[out.length - 1].rows.push(r);
		}
		return out;
	});
	// Release order can return to a group ("The Skywalker Saga" three times): its years tell the visits apart.
	const years = (rs: typeof rows) => {
		const ys = rs.flatMap((r) => (r.e.year ? [r.e.year] : []));
		if (!ys.length) return '';
		const [a, b] = [Math.min(...ys), Math.max(...ys)];
		return a === b ? String(a) : `${a}–${b}`;
	};
	let toggled = $state<Record<string, boolean>>({});
	const isOpen = (s: (typeof sections)[number], k: number) =>
		toggled[s.id] ?? (k === 0 || s.rows.some((r) => r.isNext));
	const jump = (id: string) => {
		toggled[id] = true;
	};
	// A bare Wikidata id is not a title: show nothing in its place.
	const named = (t: string) => t.trim() !== '' && !/^Q\d+$/i.test(t.trim());
	const day = (iso: string) =>
		new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
	const badge =
		'absolute grid min-w-6 place-items-center rounded-sm bg-canvas/80 px-1.5 text-xs font-bold text-ink ring-1 ring-ink/20 backdrop-blur-sm';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic -->
{#snippet entry({ e, i, n, isNext }: (typeof rows)[number])}
	<li class="grid min-w-0 content-start gap-2" data-entry={e.position}>
		<div
			class="relative rounded-md {isNext
				? 'ring-2 ring-accent ring-offset-2 ring-offset-canvas'
				: ''} {e.confidence === 'uncertain'
				? 'outline-2 outline-offset-2 outline-ink-muted outline-dashed'
				: ''}"
		>
			{#if e.film}
				<a
					href="/film/{e.film.id}"
					aria-label="{e.title}{e.year ? `, ${e.year}` : ''}"
					onclick={(ev) => quickViewClick(ev, e.film!.id)}
					class="block rounded-md no-underline transition-transform duration-(--duration-base) motion-safe:hover:-translate-y-0.5"
				>
					<Poster film={e.film} defer={i >= 8} sizes="(min-width: 1024px) 15vw, 30vw" />
				</a>
			{:else}
				<div
					class="grid aspect-[2/3] w-full content-between rounded-md bg-surface p-2.5 text-left outline-1 -outline-offset-1 outline-line-strong outline-dashed"
				>
					<span class="text-ink-muted"><Icon name="film" size={20} /></span>
					<span class="grid gap-0.5">
						<span class="text-sm leading-tight font-bold [overflow-wrap:anywhere] text-ink">
							{named(e.title) ? e.title : ''}
						</span>
						<span class="text-xs text-ink-muted">
							{e.type === 'film'
								? 'Not in the catalog'
								: e.type === 'upcoming'
									? 'Coming soon'
									: `${TYPE_LABEL[e.type]}, not in the catalog`}
						</span>
					</span>
				</div>
			{/if}
			{#if e.watched}
				<WatchedMark />
			{/if}
			{#if e.type !== 'film' && e.film}
				<span class="{badge} bottom-1.5 left-1.5 h-6 text-ink-muted">{TYPE_LABEL[e.type]}</span>
			{/if}
		</div>
		<div class="min-w-0">
			{#if isNext}<p class="text-xs font-bold text-accent-strong">Next up</p>{/if}
			{#if n !== null || named(e.title) || e.film}
				<p class="text-sm leading-snug font-semibold [overflow-wrap:anywhere] text-ink">
					<!-- The step number sits with the title, not on the artwork, where it covered a placeholder title. -->
					{#if n !== null}<span
							class="mr-1.5 inline-block min-w-6 rounded-sm bg-ink/15 px-1.5 text-center text-xs font-bold tabular-nums"
						>
							<span class="sr-only">Step </span>{n}
						</span>{/if}{named(e.title) || e.film ? e.title : ''}
				</p>
			{/if}
			<p class="text-xs text-ink-muted">
				{e.type === 'upcoming' && e.releaseDate ? day(e.releaseDate) : (e.year ?? 'Year unknown')}
			</p>
			{#if e.continuity && alternates.includes(e.continuity)}
				<p class="mt-1 w-fit rounded-sm bg-ink/10 px-1.5 text-xs font-semibold text-ink">
					Alternate continuity
				</p>
			{/if}
			{#if e.continuity && continuityNames[e.continuity]}
				<p class="mt-0.5 text-xs text-ink-muted">{continuityNames[e.continuity]}</p>
			{/if}
			{#if e.confidence === 'uncertain' || e.note}
				<p class="mt-0.5 text-xs text-ink-muted">
					{#if e.confidence === 'uncertain'}<span
							class="inline-flex items-center gap-1 font-semibold text-ink-soft"
						>
							<Icon name="alert" size={12} />Order uncertain.
						</span>
					{/if}{e.note ?? ''}
				</p>
			{/if}
		</div>
	</li>
{/snippet}

{#snippet list(rs: typeof rows)}
	<ol
		class="grid grid-cols-2 gap-x-3.5 gap-y-6 min-[26rem]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8"
	>
		{#each rs as r (r.e.position)}
			{@render entry(r)}
		{/each}
	</ol>
{/snippet}

{#if hasGroups && sections.length > 1}
	<nav
		aria-label="Jump to a phase"
		class="hide-scrollbar sticky top-(--header-h) z-30 -mx-(--page-gutter) mb-4 flex gap-1 overflow-x-auto bg-canvas/80 px-(--page-gutter) py-1.5 backdrop-blur-xl"
	>
		{#each sections as s (s.id)}
			<a
				href="#{s.id}"
				onclick={() => jump(s.id)}
				class="inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap text-ink-soft no-underline hover:bg-ink/10"
			>
				{s.title}
				<span class="ml-2 font-medium text-ink-muted tabular-nums">{years(s.rows)}</span>
			</a>
		{/each}
	</nav>
	<div class="grid gap-3">
		{#each sections as s, k (s.id)}
			<details
				id={s.id}
				open={isOpen(s, k)}
				ontoggle={(ev) => (toggled[s.id] = ev.currentTarget.open)}
				class="scroll-mt-[calc(var(--header-h)+3.5rem)] rounded-lg bg-ink/5"
			>
				<summary
					class="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-lg px-4 text-lg"
				>
					<span>
						{s.title}
						<span class="ml-2 text-sm text-ink-muted tabular-nums">{years(s.rows)}</span>
					</span>
					<span class="text-sm font-semibold text-ink-muted">
						{s.rows.length}<span class="sr-only"> entries</span>
					</span>
				</summary>
				<div class="px-4 pt-1 pb-5">{@render list(s.rows)}</div>
			</details>
		{/each}
	</div>
{:else}
	{@render list(rows)}
{/if}
