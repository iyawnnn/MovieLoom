<script lang="ts">
	import type { FilmSummary } from '../types';
	import Poster from './Poster.svelte';
	import Badge from './Badge.svelte';
	import ExternalRating from './ExternalRating.svelte';
	import { genreLabel } from '../genres';
	import { quickViewClick } from '../quickview.svelte.ts';

	let {
		film,
		href = `/film/${film.id}`,
		variant = 'poster',
		priority = false,
		defer = false,
		reason
	}: {
		film: FilmSummary;
		href?: string;
		/** landscape: the 16:9 backdrop (placeholder when there is none). poster: the 2:3 poster. */
		variant?: 'landscape' | 'poster';
		priority?: boolean;
		defer?: boolean;
		/** Shown in the quick view as "why this is here". */
		reason?: string;
	} = $props();

	const meta = $derived(
		[film.year, ...film.genres.slice(0, 2).map(genreLabel)]
			.filter((x) => x != null && x !== '')
			.join(' · ')
	);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- film routes belong to a later checkpoint -->
<!-- A real link (middle-click, no-JS, crawlers); a plain click opens the quick view instead of leaving the page. -->
<a
	{href}
	onclick={(e) => quickViewClick(e, film.id, { reason })}
	class="group block min-w-0 rounded-md no-underline"
>
	<span class="relative block">
		<Poster
			{film}
			kind={variant === 'landscape' ? 'backdrop' : 'poster'}
			decorative
			{priority}
			{defer}
			class="transition-[transform,box-shadow] duration-(--duration-base) ease-projector group-hover:shadow-lift motion-safe:group-hover:scale-[1.03] motion-safe:group-focus-visible:scale-[1.03]"
		/>
		{#if film.mature}
			<span class="absolute top-1.5 left-1.5"><Badge kind="mature" /></span>
		{/if}
	</span>
	<span class="mt-2 grid gap-0.5 px-0.5">
		<span class="line-clamp-2 text-sm leading-tight font-bold [overflow-wrap:anywhere] text-ink">
			{film.title}
		</span>
		<span class="line-clamp-1 text-xs text-ink-muted">
			{meta || 'Year unknown'}{film.titleEn && film.titleEn !== film.title
				? ` · ${film.titleEn}`
				: ''}
		</span>
		<ExternalRating rating={film.rating} compact />
	</span>
</a>
