<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconButton from './IconButton.svelte';

	// One sideways row: a heading, native overflow scroll with snap, and two buttons laid over its edges. Keyboard users tab
	// through the cards; the buttons are an extra for a mouse. Pass the cards as <li> children.
	let {
		title,
		reason,
		note,
		href,
		children
	}: {
		title: string;
		/** What puts a film in this row, for assistive tech. */
		reason?: string;
		/** The same kind of thing when everyone should see it. */
		note?: string;
		href?: string;
		children: Snippet;
	} = $props();

	const uid = $props.id();
	let scroller = $state<HTMLUListElement>();
	let canPrev = $state(false);
	let canNext = $state(true);

	function sync() {
		if (!scroller) return;
		canPrev = scroller.scrollLeft > 4;
		canNext = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 4;
	}
	function page(dir: 1 | -1) {
		if (!scroller) return;
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		scroller.scrollBy({
			left: dir * scroller.clientWidth * 0.8,
			behavior: reduce ? 'auto' : 'smooth'
		});
	}
	$effect(() => {
		if (!scroller) return;
		const ro = new ResizeObserver(sync);
		ro.observe(scroller);
		return () => ro.disconnect();
	});
	const edge =
		'absolute top-[calc(50%-3rem)] z-10 hidden bg-canvas/75 shadow-lift ring-1 ring-ink/15 hover:bg-raised disabled:pointer-events-none disabled:opacity-0 md:inline-grid';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
<section aria-labelledby="{uid}-h" class="py-(--space-shelf)">
	<header class="page-x mb-1.5">
		<div class="flex items-baseline gap-4">
			<h2 id="{uid}-h" class="text-xl">{title}</h2>
			{#if href}
				<a
					{href}
					class="inline-flex min-h-11 items-center text-sm font-medium text-ink-muted no-underline hover:text-ink"
				>
					See all<span class="sr-only"> {title}</span>
				</a>
			{/if}
		</div>
		{#if note}<p class="mt-0.5 text-sm text-ink-muted">{note}</p>{/if}
		{#if reason}<p class="sr-only">{reason}</p>{/if}
	</header>
	<div class="relative">
		<ul
			bind:this={scroller}
			onscroll={sync}
			aria-label="{title}, scroll sideways for more"
			class="hide-scrollbar flex snap-x snap-proximity scroll-px-(--page-gutter) gap-3.5 overflow-x-auto px-(--page-gutter) py-2.5 {canNext
				? 'fade-end'
				: ''}"
		>
			{@render children()}
		</ul>
		<IconButton
			icon="chevron-left"
			label="Scroll left"
			class="{edge} left-[calc(var(--page-gutter)-1.375rem)]"
			disabled={!canPrev}
			onclick={() => page(-1)}
		/>
		<IconButton
			icon="chevron-right"
			label="Scroll right"
			class="{edge} right-[calc(var(--page-gutter)-1.375rem)]"
			disabled={!canNext}
			onclick={() => page(1)}
		/>
	</div>
</section>

<style>
	.fade-end {
		mask-image: linear-gradient(to left, transparent, #000 calc(var(--page-gutter) * 1.6));
	}
</style>
