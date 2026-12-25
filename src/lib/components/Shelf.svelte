<script lang="ts">
	/** Index of the first card whose image waits for a scroll. */
	const DEFER_FROM = 3;
	import type { Shelf as ShelfData } from '../types';
	import FilmCard from './FilmCard.svelte';
	import IconButton from './IconButton.svelte';

	let {
		shelf,
		variant = 'landscape',
		priorityFirst = false,
		href,
		hrefLabel = 'See all'
	}: {
		shelf: ShelfData;
		/** landscape: 16:9 backdrop cards (default). poster: 2:3 posters, for ranked or franchise-style rows. */
		variant?: 'landscape' | 'poster';
		priorityFirst?: boolean;
		/** Optional "see all" destination. */
		href?: string;
		hrefLabel?: string;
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
			left: dir * scroller.clientWidth * 0.85,
			behavior: reduce ? 'auto' : 'smooth'
		});
	}
	$effect(() => {
		sync();
	});
	const width = $derived(
		variant === 'landscape'
			? 'w-[64vw] max-w-72 min-w-44 sm:w-56 lg:w-64 2xl:w-72'
			: 'w-[32vw] max-w-44 min-w-28 sm:w-32 lg:w-36 2xl:w-40'
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->

{#if shelf.films.length > 0}
	<section aria-labelledby="{uid}-h" class="py-(--space-shelf)">
		<header class="page-x mb-2.5 flex items-center justify-between gap-4">
			<div class="flex min-w-0 items-baseline gap-3">
				<h2 id="{uid}-h" class="text-xl font-extrabold">{shelf.title}</h2>
				<p class="sr-only">{shelf.reason}</p>
				{#if href}
					<a
						{href}
						class="inline-flex min-h-11 items-center text-sm font-semibold text-ink-muted hover:text-ink"
					>
						{hrefLabel}
					</a>
				{/if}
			</div>
			<div class="hidden gap-1.5 sm:flex">
				<IconButton
					icon="chevron-left"
					label="Scroll left"
					disabled={!canPrev}
					onclick={() => page(-1)}
				/>
				<IconButton
					icon="chevron-right"
					label="Scroll right"
					disabled={!canNext}
					onclick={() => page(1)}
				/>
			</div>
		</header>
		<!-- Native overflow scroll + snap: keyboard users tab through the cards, the buttons are an extra. -->
		<ul
			bind:this={scroller}
			onscroll={sync}
			aria-label="{shelf.title}, scroll sideways for more"
			class="hide-scrollbar flex snap-x snap-proximity scroll-px-(--page-gutter) gap-3 overflow-x-auto px-(--page-gutter) py-2"
		>
			{#each shelf.films as film, i (film.id)}
				<li class="{width} shrink-0 snap-start">
					<!-- Cards past the first few sit off-screen in a sideways row: they ask for their image only when scrolled near. -->
					<FilmCard {film} {variant} priority={priorityFirst && i < 2} defer={i >= DEFER_FROM} />
				</li>
			{/each}
		</ul>
	</section>
{/if}
