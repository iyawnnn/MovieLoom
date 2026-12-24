<script lang="ts">
	import { TYPE_LABEL, type TimelineEntry } from '../franchise';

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
				class="mt-6 list-none border-b border-line pb-1 text-sm tracking-wide text-ink-muted uppercase"
				aria-hidden="true"
			>
				{headings[i]}
			</li>
		{/if}
		<li class="flex items-start gap-4 border-b border-line py-2" data-entry={e.position}>
			<span
				class="w-10 shrink-0 pt-1 text-right text-xl text-ink-muted tabular-nums"
				aria-label={number(e, i) === null ? undefined : `Step ${number(e, i)}`}
			>
				{number(e, i) ?? ''}
			</span>
			<span class="min-w-0 flex-1">
				<span class="flex flex-wrap items-baseline gap-x-3">
					{#if e.film}
						<a href="/film/{e.film.id}" class="inline-flex min-h-11 items-center text-lg">
							{e.film.title}
						</a>
					{:else}
						<span class="inline-flex min-h-11 items-center text-lg">{e.title}</span>
					{/if}
					<span class="text-sm text-ink-muted">{e.year ?? 'Year unknown'}</span>
					<span class="rounded border border-line px-1.5 text-xs text-ink-muted">
						{TYPE_LABEL[e.type]}
					</span>
					{#if e.film?.mature}<span class="text-xs text-ink-muted">Mature</span>{/if}
					{#if e.watched}<span class="text-sm text-ink">Watched</span>{/if}
				</span>
				<span class="block text-sm text-ink-muted">
					{#if e.type === 'film' && !e.film}Not in the catalog yet.{/if}
					{#if e.confidence === 'uncertain'}Order uncertain.{/if}
					{#if e.note}{e.note}{/if}
				</span>
			</span>
		</li>
	{/each}
</ol>
