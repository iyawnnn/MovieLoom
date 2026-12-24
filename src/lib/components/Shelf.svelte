<script lang="ts">
	/** Index of the first card whose image waits for a scroll. */
	const DEFER_FROM = 5;
	import type { Shelf as ShelfData } from '../types';
	import FilmCard from './FilmCard.svelte';
	import IconButton from './IconButton.svelte';

	let { shelf, priorityFirst = false }: { shelf: ShelfData; priorityFirst?: boolean } = $props();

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
			left: dir * scroller.clientWidth * 0.9,
			behavior: reduce ? 'auto' : 'smooth'
		});
	}
	$effect(() => {
		sync();
	});
</script>

{#if shelf.films.length > 0}
	<section aria-labelledby="{uid}-h" class="py-6">
		<header class="page-x mb-4 flex items-end justify-between gap-4">
			<div>
				<h2 id="{uid}-h" class="text-xl">{shelf.title}</h2>
				<p class="text-sm text-ink-muted">{shelf.reason}</p>
			</div>
			<div class="hidden gap-2 sm:flex">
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
			class="hide-scrollbar flex snap-x snap-mandatory scroll-px-(--page-gutter) gap-3 overflow-x-auto px-(--page-gutter) pt-2 pb-4 sm:gap-4"
		>
			{#each shelf.films as film, i (film.id)}
				<li class="w-[38vw] max-w-56 min-w-28 shrink-0 snap-start sm:w-44 lg:w-52">
					<!-- Cards past the first few sit off-screen in a sideways row: they ask for their image only when scrolled near. -->
					<FilmCard {film} priority={priorityFirst && i < 2} defer={i >= DEFER_FROM} />
				</li>
			{/each}
		</ul>
	</section>
{/if}
