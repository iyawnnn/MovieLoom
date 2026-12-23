<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { FilmSummary } from '../types';
	import Poster from './Poster.svelte';
	import Badge from './Badge.svelte';

	// Backdrop-led opening. The h1 is the original title; English sits beneath it. Text lives on the scrim.
	let {
		film,
		priority = false,
		showPoster = false,
		children
	}: { film: FilmSummary; priority?: boolean; showPoster?: boolean; children?: Snippet } = $props();

	// A backdrop that fails to load is dropped so the warm canvas shows, not a broken-image icon.
	let failed = $state(false);
	let img = $state<HTMLImageElement>();
	$effect(() => {
		if (!img) return;
		if (img.complete && img.naturalWidth === 0) failed = true;
		const broke = () => (failed = true);
		img.addEventListener('error', broke);
		return () => img?.removeEventListener('error', broke);
	});
</script>

<section
	aria-label="Film"
	class="projector-light relative isolate flex min-h-[68dvh] items-end overflow-hidden md:min-h-[78dvh]"
>
	{#if film.backdropUrl && !failed}
		<img
			bind:this={img}
			src={film.backdropUrl}
			alt=""
			width="1280"
			height="720"
			loading={priority ? 'eager' : 'lazy'}
			fetchpriority={priority ? 'high' : undefined}
			decoding="async"
			class="absolute inset-0 -z-10 size-full object-cover"
		/>
	{/if}
	<div class="scrim-bottom absolute inset-0 -z-10"></div>
	<div class="page-x grid w-full gap-8 pt-32 pb-10 md:grid-cols-[minmax(0,15rem)_1fr] md:items-end">
		{#if showPoster}
			<div class="hidden w-60 md:block">
				<Poster {film} {priority} sizes="240px" />
			</div>
		{/if}
		<div class="grid max-w-3xl gap-4 {showPoster ? '' : 'md:col-span-2'}">
			{#if film.mature || film.tier === 'B'}
				<div class="flex flex-wrap gap-2">
					{#if film.mature}<Badge kind="mature" />{/if}
					{#if film.tier === 'B'}<Badge kind="not-rated" />{/if}
				</div>
			{/if}
			<h1 class="title-display text-display leading-[0.98] [overflow-wrap:anywhere]">
				{film.title}
			</h1>
			{#if film.titleEn && film.titleEn !== film.title}
				<p class="text-lg text-ink-muted">{film.titleEn}</p>
			{/if}
			{@render children?.()}
		</div>
	</div>
</section>
