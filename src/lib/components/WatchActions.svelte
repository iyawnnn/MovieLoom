<script lang="ts">
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';

	// Presentational: the page owns state and server calls, this only reports the requested next value.
	let {
		watchlist,
		watched,
		favorite,
		pending = false,
		onwatchlist,
		onwatched,
		onfavorite
	}: {
		watchlist: boolean;
		watched: boolean;
		favorite: boolean;
		pending?: boolean;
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

<div role="group" aria-label="Your film actions" class="flex flex-wrap gap-2">
	{#each actions as a (a.label)}
		<button
			type="button"
			aria-pressed={a.on}
			disabled={pending}
			onclick={() => a.fire?.(!a.on)}
			class="inline-flex min-h-11 items-center gap-2 rounded-md border px-4 text-sm font-semibold transition-colors duration-(--duration-fast) disabled:opacity-60 {a.on
				? 'border-accent bg-accent-deep/25 text-accent-strong'
				: 'border-line-strong bg-surface text-ink hover:bg-raised'}"
		>
			<Icon name={a.icon} filled={a.on} />
			{a.label}
		</button>
	{/each}
</div>
