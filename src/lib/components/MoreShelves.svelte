<script lang="ts" module>
	import type { MediaScope, Shelf as ShelfData } from '../types';

	// The rows already loaded in this tab, for each of the three home pages: Back finds the page at its full height, so the scroll
	// position still fits. Only ever set in the browser.
	type Kept = { owner: string; made: string; shelves: ShelfData[]; next: number | null };
	const kept: Partial<Record<MediaScope, Kept>> = {};
</script>

<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { watchedHere } from '../watched';
	import Button from './Button.svelte';
	import Shelf from './Shelf.svelte';
	import Skeleton from './Skeleton.svelte';

	// Loads the rest of the home shelves as the visitor nears the end of the page: one small request per few shelves,
	// never all at once. Without JavaScript the first page of shelves and a Discover link remain.
	let {
		next: start,
		order,
		owner,
		scope
	}: {
		next: number | null;
		order: string[];
		/** The account tag: one account's rows are never shown to another. */
		owner: string;
		scope: MediaScope;
	} = $props();

	const mine = untrack(() => (kept[scope]?.owner === owner ? kept[scope]! : null));
	// What the rows were built from. A film marked watched since, or another order, means they load once more.
	const made = untrack(() => JSON.stringify([start, order, [...watchedHere]]));
	let shelves = $state.raw<ShelfData[]>(mine?.shelves ?? []);
	let next = $state<number | null>(untrack(() => (mine ? mine.next : start)));
	let reloading = $state(false);
	let loading = $state(false);
	let failed = $state(false);
	let sentinel = $state<HTMLDivElement>();
	let ctrl: AbortController | undefined;

	async function get(from: number) {
		const r = await fetch(`/api/shelves?from=${from}&scope=${scope}&order=${order.join(',')}`, {
			signal: ctrl?.signal
		});
		if (!r.ok) throw new Error(String(r.status));
		return (await r.json()) as { shelves: ShelfData[]; next: number | null };
	}

	const keep = () => (kept[scope] = { owner, made, shelves, next });

	/** The rows already here, once more. They stay on screen until the new ones have arrived, or if that fails. */
	async function reload() {
		const until = next ?? Infinity;
		reloading = true;
		ctrl = new AbortController();
		const rows: ShelfData[] = [];
		let at = start;
		try {
			while (at !== null && at < until) {
				const page = await get(at);
				rows.push(...page.shelves);
				at = page.next;
			}
			shelves = rows;
			next = at;
			keep();
		} catch {
			/* the rows on screen are still good enough */
		} finally {
			reloading = false;
		}
	}
	onMount(() => {
		if (mine && mine.made !== made) void reload();
	});

	async function more() {
		if (next === null || loading) return;
		loading = true;
		failed = false;
		ctrl = new AbortController();
		try {
			const page = await get(next);
			shelves = [...shelves, ...page.shelves];
			next = page.next;
			keep();
		} catch (e) {
			if ((e as Error)?.name !== 'AbortError') failed = true;
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (!sentinel || next === null || failed || reloading) return;
		const io = new IntersectionObserver(
			(e) => {
				if (e.some((x) => x.isIntersecting)) void more();
			},
			{ rootMargin: '600px 0px' }
		);
		io.observe(sentinel);
		return () => io.disconnect();
	});
	$effect(() => () => ctrl?.abort());
</script>

{#each shelves as shelf (shelf.id)}
	<Shelf {shelf} variant={shelf.variant ?? 'landscape'} />
{/each}

{#if next !== null}
	<div bind:this={sentinel} class="page-x py-6" aria-live="polite">
		{#if failed}
			<p class="mb-2 text-sm text-ink-muted" role="alert">More shelves could not be loaded.</p>
			<Button onclick={more}>Try again</Button>
		{:else if loading}
			<span class="sr-only">Loading more shelves</span>
			<div class="flex gap-3.5 overflow-hidden" aria-hidden="true">
				{#each [0, 1, 2, 3] as n (n)}
					<Skeleton
						shape="landscape"
						class="w-[70vw] shrink-0 sm:w-[38vw] lg:w-[25.5vw] xl:w-[21.5vw]"
					/>
				{/each}
			</div>
		{/if}
	</div>
{/if}
