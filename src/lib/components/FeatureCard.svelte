<script lang="ts">
	import { genreLabel, mainGenre } from '../genres';
	import { runLabel, titleHref } from '../media';
	import { viewer } from '../library-state.svelte';
	import type { FilmSummary } from '../types';
	import Icon from '../ui/Icon.svelte';
	import ArtBackdrop from './ArtBackdrop.svelte';
	import Button from './Button.svelte';
	import QuickActions from './QuickActions.svelte';

	// The first title of a list, large: its still with what a viewer needs to decide written on it. The title link covers the
	// whole card, with the buttons above it.
	let {
		film,
		overview = null,
		hasTrailer = false
	}: { film: FilmSummary; overview?: string | null; hasTrailer?: boolean } = $props();
</script>

<article
	class="group hero-frame flex min-h-[19rem] flex-col justify-end rounded-lg sm:min-h-[22rem] lg:h-full lg:min-h-0"
>
	<div
		class="absolute inset-0 -z-20 transition-transform duration-500 ease-projector motion-safe:group-hover:scale-[1.02]"
	>
		<ArtBackdrop
			src={film.backdropUrl ?? film.posterUrl}
			seed={film.id}
			priority
			sizes="(min-width: 1024px) 50vw, 180vw"
		/>
	</div>
	<div class="scrim absolute inset-0 -z-10"></div>
	<!-- eslint-disable svelte/no-navigation-without-resolve -- title routes are dynamic -->
	<div class="grid gap-2 p-4 sm:gap-2.5 sm:p-6 lg:p-7">
		<h2 class="line-clamp-2 text-2xl leading-tight [overflow-wrap:anywhere] sm:text-3xl">
			<a href={titleHref(film)} class="no-underline after:absolute after:inset-0">{film.title}</a>
		</h2>
		<ul class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-semibold text-ink-soft">
			{#if film.rating}
				<li class="inline-flex items-center gap-1.5">
					<span class="text-gold"><Icon name="star" size={14} filled /></span>
					<span class="sr-only">Rated</span>
					{film.rating.score.toFixed(1)}
					<span class="font-normal text-ink-soft/80">{film.rating.source}</span>
				</li>
			{/if}
			{#if film.year}<li>{film.year}</li>{/if}
			{#if film.kind === 'show'}<li>{runLabel(film) ?? 'TV show'}</li>{/if}
			{#each film.genres.slice(0, 2) as g, i (g)}<li class={i ? 'max-sm:hidden' : ''}>
					{mainGenre(g) ?? genreLabel(g)}
				</li>{/each}
		</ul>
		{#if overview}
			<p class="line-clamp-2 max-w-[60ch] text-sm leading-relaxed text-ink-soft sm:line-clamp-3">
				{overview}
			</p>
		{/if}
		<div
			class="relative z-10 mt-1.5 flex gap-2 sm:w-fit sm:gap-2.5 max-sm:[&>a]:grow max-sm:[&>a]:px-3"
		>
			{#if hasTrailer}
				<Button variant="primary" href="{titleHref(film)}#trailer">
					<Icon name="play" size={16} filled /> Watch trailer
				</Button>
			{/if}
			<Button variant={hasTrailer ? 'secondary' : 'primary'} href={titleHref(film)}>
				View details
			</Button>
			{#if viewer.signedIn}<QuickActions {film} inline />{/if}
		</div>
	</div>
</article>

<style>
	.scrim {
		background: linear-gradient(
			to top,
			rgb(9 9 11 / 0.95) 8%,
			rgb(9 9 11 / 0.72) 42%,
			rgb(9 9 11 / 0.1) 78%,
			transparent
		);
	}
</style>
