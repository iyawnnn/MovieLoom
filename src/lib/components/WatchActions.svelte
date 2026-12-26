<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';

	// Presentational: the page owns state and server calls, this only reports the requested next value.
	let {
		watchlist,
		watched,
		favorite,
		pending = false,
		compact = false,
		lead,
		onwatchlist,
		onwatched,
		onfavorite
	}: {
		watchlist: boolean;
		watched: boolean;
		favorite: boolean;
		pending?: boolean;
		/** Round icon buttons, named for assistive tech and on hover. */
		compact?: boolean;
		/** Placed first in the row, outside the group. */
		lead?: Snippet;
		onwatchlist?: (next: boolean) => void;
		onwatched?: (next: boolean) => void;
		onfavorite?: (next: boolean) => void;
	} = $props();

	const actions = $derived([
		{ label: 'Watchlist', icon: 'bookmark' as IconName, on: watchlist, fire: onwatchlist },
		{ label: 'Watched', icon: 'check' as IconName, on: watched, fire: onwatched },
		{ label: 'Favorite', icon: 'heart' as IconName, on: favorite, fire: onfavorite }
	]);
</script>

<div class="flex flex-wrap items-center gap-2.5">
	{@render lead?.()}
	<div role="group" aria-label="Your film actions" class="flex flex-wrap gap-2.5">
		{#each actions as a (a.label)}
			<button
				type="button"
				aria-pressed={a.on}
				aria-label={compact ? a.label : undefined}
				title={compact ? a.label : undefined}
				disabled={pending}
				onclick={() => a.fire?.(!a.on)}
				class="inline-flex items-center justify-center gap-2 rounded-full text-sm {compact
					? 'size-12 backdrop-blur-md'
					: 'min-h-11 px-4'} font-semibold transition-colors duration-(--duration-fast) disabled:opacity-60 {a.on
					? 'bg-ink text-canvas'
					: 'bg-ink/12 text-ink hover:bg-ink/20'}"
			>
				<Icon name={a.icon} filled={a.on} />
				{#if !compact}{a.label}{/if}
			</button>
		{/each}
	</div>
</div>
