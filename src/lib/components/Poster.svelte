<script lang="ts">
	import type { FilmSummary } from '../types';

	// Posters are always 2:3. width/height are the intrinsic size of the largest cached thumb, they reserve space (no layout shift).
	let {
		film,
		priority = false,
		sizes = '(min-width: 1024px) 14rem, 40vw',
		srcset,
		lqip,
		class: extra = ''
	}: {
		film: Pick<FilmSummary, 'title' | 'year' | 'posterUrl'>;
		/** The LCP poster: eager, high priority. Everything else lazy. */
		priority?: boolean;
		sizes?: string;
		srcset?: string;
		/** Optional tiny data URI shown blurred until the real image arrives (blur-up). */
		lqip?: string;
		class?: string;
	} = $props();

	const label = $derived(film.year ? `${film.title} (${film.year})` : film.title);
	let loaded = $state(false);
</script>

<div
	class="bg-raised shadow-lift relative aspect-[2/3] w-full overflow-hidden rounded-md {extra}"
	style:background-image={lqip && !loaded ? `url("${lqip}")` : undefined}
	style:background-size="cover"
>
	{#if film.posterUrl}
		<img
			src={film.posterUrl}
			{srcset}
			{sizes}
			alt="{label} poster"
			width="342"
			height="513"
			loading={priority ? undefined : 'lazy'}
			fetchpriority={priority ? 'high' : undefined}
			decoding="async"
			class="size-full object-cover transition-opacity duration-(--duration-base) {loaded || !lqip
				? 'opacity-100'
				: 'opacity-0'}"
			onload={() => (loaded = true)}
		/>
	{:else}
		<!-- Generated typographic placeholder: the title is the poster. -->
		<div
			role="img"
			aria-label="{label}, no poster available"
			class="grain from-raised to-surface grid size-full content-between bg-gradient-to-b p-3 text-left"
		>
			<span class="eyebrow">No poster</span>
			<span class="title-display text-ink text-lg leading-tight [overflow-wrap:anywhere]">
				{film.title}
				{#if film.year}<span class="text-ink-muted mt-1 block font-sans text-xs font-normal">
						{film.year}
					</span>{/if}
			</span>
		</div>
	{/if}
</div>
