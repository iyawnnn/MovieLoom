<script lang="ts" module>
	import type { FilmSummary } from '../types';

	interface Item {
		film: FilmSummary;
		reason: string;
	}
	// A refreshed row survives moving around the site in this tab. Only ever set by a click, so never on the server.
	let kept: { owner: string; items: Item[] } | null = null;
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { loadSeen, saveSeen, withShown } from '../for-you';
	import { viewerReason } from '../reason';
	import { watchedHere } from '../watched';
	import FilmCard from './FilmCard.svelte';
	import IconButton from './IconButton.svelte';
	import Rail from './Rail.svelte';

	let { items: first, owner }: { items: Item[]; owner: string } = $props();

	let fresh = $state.raw<Item[] | null>(untrack(() => (kept?.owner === owner ? kept.items : null)));
	let loading = $state(false);
	let message = $state('');
	let done = $state('');
	let root = $state<HTMLElement>();
	const items = $derived((fresh ?? first).filter((i) => !watchedHere.get(i.film.id)));

	async function refresh() {
		if (loading) return;
		loading = true;
		message = done = '';
		const shown = (fresh ?? first).map((i) => i.film.id);
		const seen = withShown(loadSeen(owner), shown);
		try {
			const r = await fetch('/api/for-you', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ seen })
			});
			if (r.status === 429) message = 'That is a lot of refreshing. Try again in a minute.';
			else if (r.status === 401) message = 'Your session ended. Sign in again to refresh.';
			else if (!r.ok) message = 'New picks could not be loaded. Try again.';
			else {
				const next = (await r.json()) as { items: Item[]; restarted: boolean };
				if (!next.items.length) message = 'There is nothing new to suggest right now.';
				else {
					const ids = next.items.map((i) => i.film.id);
					saveSeen(owner, withShown(next.restarted ? shown : seen, ids));
					fresh = next.items;
					kept = { owner, items: next.items };
					done = 'New recommendations loaded.';
					if (next.restarted)
						message = 'You have seen every close match, so earlier picks can appear again.';
					root?.querySelector('ul')?.scrollTo({ left: 0 });
				}
			}
		} catch {
			message = 'You appear to be offline. Try again.';
		} finally {
			loading = false;
		}
	}
</script>

{#if items.length || fresh}
	<div bind:this={root} aria-busy={loading}>
		<Rail title="For You">
			{#snippet actions()}
				<IconButton
					icon="refresh"
					label="Refresh recommendations"
					title="Refresh recommendations"
					aria-disabled={loading}
					class="refresh self-center {loading ? 'busy' : ''}"
					onclick={refresh}
				/>
				<p class="text-sm text-ink-muted empty:hidden" role="status">
					{message}{#if done}<span class="sr-only">{done}</span>{/if}
				</p>
			{/snippet}
			{#each items as item, i (item.film.id)}
				<li
					class="w-[70vw] max-w-[27rem] shrink-0 snap-start transition-opacity duration-(--duration-base) sm:w-[38vw] lg:w-[25.5vw] xl:w-[21.5vw] {loading
						? 'opacity-45'
						: ''}"
				>
					<FilmCard film={item.film} variant="landscape" defer={i >= 4} reason={item.reason} />
					{#if viewerReason(item.reason)}
						<p class="mt-0.5 truncate px-0.5 text-xs text-ink-muted" title={item.reason}>
							{viewerReason(item.reason)}
						</p>
					{/if}
				</li>
			{/each}
		</Rail>
	</div>
{/if}

<style>
	div :global(.refresh) {
		background: transparent;
		color: var(--color-ink-muted);
	}
	div :global(.refresh svg) {
		width: 1.0625rem;
		height: 1.0625rem;
	}
	div :global(.refresh:is(:hover, :focus-visible)) {
		background: rgb(255 255 255 / 0.1);
		color: var(--color-ink);
	}
	@media (prefers-reduced-motion: no-preference) {
		div :global(.busy svg) {
			animation: turn 1.1s linear infinite;
		}
	}
	@keyframes turn {
		to {
			transform: rotate(1turn);
		}
	}
</style>
