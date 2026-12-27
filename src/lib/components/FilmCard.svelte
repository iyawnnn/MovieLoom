<script lang="ts">
	import type { FilmSummary } from '../types';
	import Icon from '../ui/Icon.svelte';
	import Poster from './Poster.svelte';
	import { genreLabel } from '../genres';
	import { quickViewClick } from '../quickview.svelte.ts';

	let {
		film,
		href = `/film/${film.id}`,
		variant = 'poster',
		priority = false,
		defer = false,
		caption = true,
		wrap = false,
		reason,
		sizes
	}: {
		film: FilmSummary;
		href?: string;
		/** landscape: a 16:9 still. poster: the 2:3 poster. */
		variant?: 'landscape' | 'poster';
		priority?: boolean;
		defer?: boolean;
		/** Off in ranked rows, where the poster and the number are the card (the name stays for assistive tech). */
		caption?: boolean;
		/** Two lines for the title, where films share a long beginning (a franchise). */
		wrap?: boolean;
		/** Shown in the quick view as "why this is here". */
		reason?: string;
		sizes?: string;
	} = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- film routes are dynamic -->
<!-- A real link (middle-click, no-JS, crawlers); a plain click opens the quick view instead of leaving the page. -->
<a
	{href}
	onclick={(e) => quickViewClick(e, film.id, { reason })}
	class="group block min-w-0 rounded-md no-underline"
>
	<span
		class="relative block rounded-md transition-transform duration-(--duration-base) ease-projector motion-safe:group-hover:scale-[1.025]"
	>
		<Poster
			{film}
			kind={variant === 'landscape' ? 'backdrop' : 'poster'}
			decorative
			{priority}
			{defer}
			{sizes}
			class="shadow-lift"
		/>
		<!-- A light edge keeps dark artwork off the dark page, and answers the pointer. -->
		<span
			class="pointer-events-none absolute inset-0 rounded-md ring-1 ring-ink/8 transition-shadow duration-(--duration-base) ring-inset group-hover:ring-ink/35"
		></span>
	</span>
	<span class={caption ? 'mt-2.5 grid gap-0.5 px-0.5' : 'sr-only'}>
		<span class="{wrap ? 'line-clamp-2' : 'truncate'} text-sm leading-snug font-semibold text-ink">
			{film.title}
		</span>
		<span class="flex min-w-0 items-center gap-x-2.5 text-sm text-ink-muted">
			{#if film.rating}
				<span class="inline-flex shrink-0 items-center gap-1 font-semibold text-ink-soft">
					<span class="text-gold"><Icon name="star" size={12} filled /></span>
					<span class="sr-only">Rated</span>
					{film.rating.score.toFixed(1)}
					<span class="sr-only">out of 10 on {film.rating.source}.</span>
				</span>
			{/if}
			<span class="shrink-0">{film.year ?? 'Year unknown'}</span>
			{#if film.genres[0]}<span class="truncate">{genreLabel(film.genres[0])}</span>{/if}
		</span>
	</span>
</a>
