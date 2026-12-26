<script lang="ts">
	import type { Shelf as ShelfData } from '../types';
	import Button from './Button.svelte';
	import Shelf from './Shelf.svelte';
	import Skeleton from './Skeleton.svelte';

	// Loads the rest of the home shelves as the visitor nears the end of the page: one small request per few shelves,
	// never all at once. Without JavaScript the first page of shelves and a Browse link remain.
	let { next: start, order }: { next: number | null; order: string[] } = $props();

	let shelves = $state<ShelfData[]>([]);
	// svelte-ignore state_referenced_locally
	let next = $state<number | null>(start);
	let loading = $state(false);
	let failed = $state(false);
	let sentinel = $state<HTMLDivElement>();
	let ctrl: AbortController | undefined;

	async function more() {
		if (next === null || loading) return;
		loading = true;
		failed = false;
		ctrl = new AbortController();
		try {
			const r = await fetch(`/api/shelves?from=${next}&order=${order.join(',')}`, {
				signal: ctrl.signal
			});
			if (!r.ok) throw new Error(String(r.status));
			const page = (await r.json()) as { shelves: ShelfData[]; next: number | null };
			shelves = [...shelves, ...page.shelves];
			next = page.next;
		} catch (e) {
			if ((e as Error)?.name !== 'AbortError') failed = true;
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (!sentinel || next === null || failed) return;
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
