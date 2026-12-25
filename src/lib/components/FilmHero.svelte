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
	class="projector-light relative isolate flex items-end overflow-hidden {film.backdropUrl &&
	!failed
		? 'min-h-[26rem] md:min-h-[32rem]'
		: ''}"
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
	<div class="film-scrim absolute inset-0 -z-10"></div>
	<div
		class="page-x grid w-full gap-8 {film.backdropUrl && !failed
			? 'pt-24'
			: 'pt-10'} pb-8 md:grid-cols-[minmax(0,11rem)_1fr] md:items-end"
	>
		{#if showPoster}
			<div class="hidden w-44 md:block">
				<Poster {film} {priority} sizes="176px" />
			</div>
		{/if}
		<div class="grid max-w-3xl gap-3 {showPoster ? '' : 'md:col-span-2'}">
			{#if film.mature || film.tier === 'B'}
				<div class="flex flex-wrap gap-2">
					{#if film.mature}<Badge kind="mature" />{/if}
					{#if film.tier === 'B'}<Badge kind="not-rated" />{/if}
				</div>
			{/if}
			<h1
				class="text-display leading-[1.04] font-extrabold tracking-tight [overflow-wrap:anywhere]"
			>
				{film.title}
			</h1>
			{#if film.titleEn && film.titleEn !== film.title}
				<p class="text-base text-ink-soft/80">{film.titleEn}</p>
			{/if}
			{@render children?.()}
		</div>
	</div>
</section>

<style>
	/* Dark veil for the text, with the page rising into it at the bottom. */
	.film-scrim {
		background:
			linear-gradient(to top, #000 4%, rgb(0 0 0 / 0.55) 45%, rgb(0 0 0 / 0.25)),
			linear-gradient(to right, rgb(0 0 0 / 0.6), transparent 70%);
	}
</style>
