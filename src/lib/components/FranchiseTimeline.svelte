<script lang="ts">
	import { TYPE_LABEL, type TimelineEntry } from '../franchise';
	import Poster from './Poster.svelte';
	import Icon from '../ui/Icon.svelte';

	// One viewing-order list. A number is shown only when the view gives one: release order is counted from dates,
	// story order shows the sourced position. Entries the catalog does not hold keep their place, unlinked.
	let {
		items,
		numbered = 'index',
		groups = {}
	}: {
		items: TimelineEntry[];
		numbered?: 'index' | 'story' | 'none';
		/** Group key to display name; a heading appears where the group changes. */
		groups?: Record<string, string>;
	} = $props();

	// A heading appears when the group differs from the last entry that had one (shorts and series often carry none).
	const headings = $derived.by(() => {
		let last: string | null = null;
		return items.map((e) => {
			if (!e.group || e.group === last) return null;
			last = e.group;
			return groups[e.group] ?? e.group;
		});
	});
	const number = (e: TimelineEntry, i: number) =>
		numbered === 'story' ? e.storyOrder : numbered === 'index' ? i + 1 : null;
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic -->
<ol class="grid gap-0">
	{#each items as e, i (e.position)}
		{#if headings[i]}
			<li
				class="mt-8 list-none border-b border-accent-deep pb-1.5 text-sm font-bold tracking-wider text-ink uppercase"
				aria-hidden="true"
			>
				{headings[i]}
			</li>
		{/if}
		<li class="flex items-center gap-3 border-b border-line py-3 sm:gap-4" data-entry={e.position}>
			<span
				class="w-8 shrink-0 text-right text-xl font-bold text-ink-muted tabular-nums sm:w-10"
				aria-label={number(e, i) === null ? undefined : `Step ${number(e, i)}`}
			>
				{number(e, i) ?? ''}
			</span>
			<span class="w-12 shrink-0 sm:w-14">
				{#if e.film}
					<Poster film={e.film} defer={i >= 6} sizes="56px" />
				{:else}
					<span class="block aspect-[2/3] rounded-md border border-dashed border-line"></span>
				{/if}
			</span>
			<span class="min-w-0 flex-1">
				<span class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
					{#if e.film}
						<a href="/film/{e.film.id}" class="inline-flex min-h-11 items-center text-lg font-bold">
							{e.film.title}
						</a>
					{:else}
						<span class="inline-flex min-h-11 items-center text-lg font-bold">{e.title}</span>
					{/if}
					<span class="text-sm text-ink-muted">{e.year ?? 'Year unknown'}</span>
					<span class="rounded-sm border border-line-strong px-1.5 text-xs text-ink-muted">
						{TYPE_LABEL[e.type]}
					</span>
					{#if e.film?.mature}<span class="text-xs text-ink-muted">Mature</span>{/if}
					{#if e.watched}
						<span class="inline-flex items-center gap-1 text-sm font-semibold text-ink">
							<Icon name="check" size={16} /> Watched
						</span>
					{/if}
				</span>
				{#if (e.type === 'film' && !e.film) || e.confidence === 'uncertain' || e.note}
					<span class="block text-sm text-ink-muted">
						{#if e.type === 'film' && !e.film}Not in the catalog.{/if}
						{#if e.confidence === 'uncertain'}Order uncertain.{/if}
						{#if e.note}{e.note}{/if}
					</span>
				{/if}
			</span>
		</li>
	{/each}
</ol>
