<script lang="ts">
	import type { Shelf as ShelfData } from '../types';
	import FilmCard from './FilmCard.svelte';
	import Rail from './Rail.svelte';

	let {
		shelf,
		variant = 'landscape',
		note
	}: {
		shelf: ShelfData;
		/** landscape: 16:9 stills (default). poster: 2:3 posters. ranked: posters beside their place in the list. */
		variant?: 'landscape' | 'poster' | 'ranked';
		note?: string;
	} = $props();

	// Cards past the first few sit off-screen in a sideways row: they ask for their image only when scrolled near.
	const DEFER_FROM = 4;
	const width = $derived(
		variant === 'landscape'
			? 'w-[70vw] max-w-[27rem] sm:w-[38vw] lg:w-[25.5vw] xl:w-[21.5vw]'
			: 'w-[38vw] max-w-56 sm:w-[23vw] lg:w-[14.5vw]'
	);
</script>

{#if shelf.films.length > 0}
	<Rail title={shelf.title} reason={note ? undefined : shelf.reason} {note}>
		{#each shelf.films as film, i (film.id)}
			{#if variant === 'ranked'}
				<li class="flex shrink-0 snap-start items-end">
					<span class="rank {i === 9 ? 'ten' : ''}">
						<span class="sr-only">Number </span>{i + 1}
					</span>
					<div class="relative w-[42vw] max-w-64 sm:w-[24vw] lg:w-[14.5vw]">
						<FilmCard {film} defer={i >= DEFER_FROM} caption={false} />
					</div>
				</li>
			{:else}
				<li class="{width} shrink-0 snap-start">
					<FilmCard
						{film}
						{variant}
						defer={i >= DEFER_FROM}
						sizes={variant === 'poster' ? '(min-width: 1024px) 14.5vw, 38vw' : undefined}
					/>
				</li>
			{/if}
		{/each}
	</Rail>
{/if}

<style>
	/* An outlined numeral, half behind the poster it ranks. */
	.rank {
		font-size: clamp(8rem, 14vw, 15rem);
		font-weight: 700;
		line-height: 0.74;
		letter-spacing: -0.08em;
		font-variant-numeric: lining-nums;
		color: transparent;
		-webkit-text-stroke: 2px rgb(255 255 255 / 0.42);
		margin-right: -0.09em;
		padding-bottom: 0.02em;
	}
	.ten {
		letter-spacing: -0.13em;
	}
	@media (forced-colors: active) {
		.rank {
			color: CanvasText;
		}
	}
</style>
