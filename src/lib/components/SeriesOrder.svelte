<script lang="ts">
	import type { FilmSummary } from '../types';

	// FR-F1..F3: numbers appear only on source-verified steps; everything else is listed by year, unnumbered.
	let {
		members,
		currentId,
		sourceLabel = 'Source'
	}: {
		members: {
			film: Pick<FilmSummary, 'id' | 'title' | 'year'>;
			ordinal: number | null;
			sourceUrl?: string | null;
		}[];
		currentId?: string;
		sourceLabel?: string;
	} = $props();

	const verified = $derived(members.filter((m) => m.ordinal !== null));
	const unverified = $derived(members.filter((m) => m.ordinal === null));
	const safeUrl = (u: string) => /^https?:\/\//i.test(u);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; ids are dynamic so typed resolve() adds nothing -->

{#snippet row(m: (typeof members)[number])}
	<span class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
		{#if m.film.id === currentId}
			<span class="text-base font-extrabold text-accent-strong" aria-current="page">
				{m.film.title}
			</span>
		{:else}
			<a href="/film/{m.film.id}" class="inline-flex min-h-11 items-center text-base font-bold">
				{m.film.title}
			</a>
		{/if}
		<span class="text-sm text-ink-muted">{m.film.year ?? 'Year unknown'}</span>
	</span>
{/snippet}

{#if verified.length}
	<ol class="grid gap-1">
		{#each verified as m (m.film.id)}
			<li class="flex items-center gap-4 border-b border-line py-1">
				<span
					class="w-10 text-right text-xl font-extrabold text-accent-strong tabular-nums"
					aria-label="Step {m.ordinal}"
				>
					{m.ordinal}
				</span>
				{@render row(m)}
				{#if m.sourceUrl && safeUrl(m.sourceUrl)}
					<a
						href={m.sourceUrl}
						rel="noopener noreferrer"
						class="inline-flex min-h-11 items-center text-sm text-ink-muted underline"
					>
						{sourceLabel}<span class="sr-only"> for step {m.ordinal}</span>
					</a>
				{/if}
			</li>
		{/each}
	</ol>
{/if}
{#if unverified.length}
	<div class={verified.length ? 'mt-6' : ''}>
		<p class="max-w-prose text-sm text-ink-muted">
			{verified.length
				? 'These films belong to the series, but no source confirms where they fit in the order.'
				: 'Viewing order not verified. No source confirms a numbered order, so these films are listed by release year.'}
		</p>
		<ul class="mt-2 grid gap-1">
			{#each unverified as m (m.film.id)}
				<li class="flex items-center border-b border-line py-1">{@render row(m)}</li>
			{/each}
		</ul>
	</div>
{/if}
