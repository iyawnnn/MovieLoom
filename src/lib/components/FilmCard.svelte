<script lang="ts">
	import type { FilmSummary } from '../types';
	import Poster from './Poster.svelte';
	import Badge from './Badge.svelte';

	let {
		film,
		href = `/film/${film.id}`,
		priority = false,
		defer = false
	}: { film: FilmSummary; href?: string; priority?: boolean; defer?: boolean } = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- film routes belong to a later checkpoint -->
<!-- Poster-only tile. On hover-capable devices the caption appears on hover or focus, on touch it is always shown. -->
<a
	{href}
	class="group relative block rounded-md no-underline transition-transform duration-(--duration-base) ease-projector hover:-translate-y-1 focus-visible:-translate-y-1"
>
	<Poster {film} {priority} {defer} />
	{#if film.mature}
		<span class="absolute top-2 left-2"><Badge kind="mature" /></span>
	{/if}
	<span
		class="scrim-bottom absolute inset-x-0 bottom-0 grid gap-0.5 rounded-b-md p-3 pt-10 transition-opacity duration-(--duration-base) [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-visible:opacity-100"
	>
		<span class="title-display text-base leading-tight text-ink">{film.title}</span>
		<span class="text-xs text-ink-muted">
			{film.year ?? 'Year unknown'}{film.titleEn && film.titleEn !== film.title
				? ` · ${film.titleEn}`
				: ''}
		</span>
	</span>
</a>
