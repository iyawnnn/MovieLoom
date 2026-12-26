<script lang="ts">
	import type { Shelf as ShelfData } from '../types';
	import FilmCard from './FilmCard.svelte';
	import Rail from './Rail.svelte';
	import RankNumeral from './RankNumeral.svelte';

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
	<Rail
		title={shelf.title}
		reason={note ? undefined : shelf.reason}
		{note}
		captioned={variant !== 'ranked'}
	>
		{#each shelf.films as film, i (film.id)}
			{#if variant === 'ranked'}
				<!-- Sizes hang off the poster's width, so number and poster keep their proportions on every screen. -->
				<li
					class="flex shrink-0 snap-start items-end gap-2 [--w:clamp(8.5rem,14.5vw,16rem)] sm:gap-2.5"
				>
					<span class="flex h-[calc(var(--w)*0.92)]"><RankNumeral n={i + 1} /></span>
					<div class="w-(--w)">
						<FilmCard
							{film}
							defer={i >= DEFER_FROM}
							caption={false}
							sizes="(min-width: 1024px) 14.5vw, 38vw"
						/>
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
