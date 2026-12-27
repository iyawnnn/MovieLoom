<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';

	// Presentational: the page owns state and server calls, this only reports the requested next value. Round `.toggle`
	// buttons (app.css), named for assistive tech and on hover.
	let {
		watchlist,
		watching,
		watched,
		favorite,
		pending = false,
		lead,
		onwatchlist,
		onwatching,
		onwatched,
		onfavorite
	}: {
		watchlist: boolean;
		/** Only a show has this state; leave it out and there is no button. */
		watching?: boolean;
		watched: boolean;
		favorite: boolean;
		pending?: boolean;
		/** Placed first in the row, outside the group. */
		lead?: Snippet;
		onwatchlist?: (next: boolean) => void;
		onwatching?: (next: boolean) => void;
		onwatched?: (next: boolean) => void;
		onfavorite?: (next: boolean) => void;
	} = $props();

	const actions = $derived([
		{
			label: 'Watchlist',
			icon: 'bookmark' as IconName,
			on: watchlist,
			fire: onwatchlist,
			title: watchlist ? 'On your watchlist' : 'Add to watchlist'
		},
		...(watching === undefined
			? []
			: [
					{
						label: 'Watching',
						icon: 'eye' as IconName,
						on: watching,
						fire: onwatching,
						title: watching ? 'You are watching this' : 'Mark as watching'
					}
				]),
		{
			label: 'Watched',
			icon: 'check' as IconName,
			on: watched,
			fire: onwatched,
			title: watched ? 'Watched' : 'Mark as watched'
		},
		{
			label: 'Favorite',
			icon: 'heart' as IconName,
			on: favorite,
			fire: onfavorite,
			title: favorite ? 'One of your favorites' : 'Add to favorites'
		}
	]);
</script>

<div class="flex flex-wrap items-center gap-2.5">
	{@render lead?.()}
	<div role="group" aria-label="Your actions" class="flex flex-wrap gap-2.5">
		{#each actions as a (a.label)}
			<button
				type="button"
				aria-pressed={a.on}
				aria-label={a.label}
				title={a.title}
				aria-disabled={pending}
				onclick={() => !pending && a.fire?.(!a.on)}
				class="toggle size-12"
			>
				<Icon name={a.icon} size={21} filled={a.on} />
			</button>
		{/each}
	</div>
</div>
