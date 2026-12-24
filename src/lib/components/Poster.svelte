<script lang="ts">
	import type { FilmSummary } from '../types';

	// Posters are always 2:3. width/height are the intrinsic size of the largest cached thumb, they reserve space (no layout shift).
	let {
		film,
		priority = false,
		defer = false,
		sizes = '(min-width: 1024px) 14rem, 40vw',
		srcset,
		lqip,
		class: extra = ''
	}: {
		film: Pick<FilmSummary, 'title' | 'year' | 'posterUrl'>;
		/** The LCP poster: eager, high priority. Everything else lazy. */
		priority?: boolean;
		/** Request the image only once the poster is within 300px of the viewport (sideways shelves, where native lazy loading fetches far too many). */
		defer?: boolean;
		sizes?: string;
		srcset?: string;
		/** Optional tiny data URI shown blurred until the real image arrives (blur-up). */
		lqip?: string;
		class?: string;
	} = $props();

	const label = $derived(film.year ? `${film.title} (${film.year})` : film.title);
	let loaded = $state(false);
	// A poster that fails (host down, blocked, deleted) falls back to the typographic placeholder, never a broken icon.
	let failed = $state(false);
	let img = $state<HTMLImageElement>();
	let frame = $state<HTMLDivElement>();
	// Only the initial value matters: a card is deferred or not for its whole life.
	// svelte-ignore state_referenced_locally
	let near = $state(!defer);
	$effect(() => {
		if (near || !frame) return;
		const io = new IntersectionObserver(
			(e) => {
				if (e.some((x) => x.isIntersecting)) {
					near = true;
					io.disconnect();
				}
			},
			{ rootMargin: '300px' }
		);
		io.observe(frame);
		return () => io.disconnect();
	});
	// An inline onload attribute would be blocked by the CSP (no script-src-attr), so listen from script instead.
	$effect(() => {
		if (!img) return;
		if (img.complete) {
			// Already settled before hydration: the load/error event has passed.
			if (img.naturalWidth > 0) loaded = true;
			else failed = true;
		}
		const done = () => (loaded = true);
		const broke = () => (failed = true);
		img.addEventListener('load', done);
		img.addEventListener('error', broke);
		return () => {
			img?.removeEventListener('load', done);
			img?.removeEventListener('error', broke);
		};
	});
</script>

<div
	bind:this={frame}
	class="@container relative aspect-[2/3] w-full overflow-hidden rounded-md bg-raised shadow-lift {extra}"
	style:background-image={lqip && !loaded ? `url("${lqip}")` : undefined}
	style:background-size="cover"
>
	{#if film.posterUrl && !near}
		<!-- Waiting to scroll into range: an empty frame the size of the poster, so nothing shifts when it loads. -->
		<div class="size-full"></div>
		<!-- Without JavaScript nothing would ever scroll it into range. -->
		<noscript>
			<img
				src={film.posterUrl}
				alt="{label} poster"
				width="342"
				height="513"
				loading="lazy"
				class="absolute inset-0 size-full object-cover"
			/>
		</noscript>
	{:else if film.posterUrl && !failed}
		<img
			bind:this={img}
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
		/>
	{:else}
		<!-- Generated typographic placeholder: the title is the poster. -->
		<div
			role="img"
			aria-label="{label}, no poster available"
			class="grain grid size-full content-between bg-gradient-to-b from-raised to-surface p-3 text-left @max-[8rem]:p-1.5"
		>
			<span class="eyebrow @max-[8rem]:hidden">No poster</span>
			<span
				class="title-display text-lg leading-tight [overflow-wrap:anywhere] text-ink @max-[8rem]:text-xs"
			>
				{film.title}
				{#if film.year}<span
						class="mt-1 block font-sans text-xs font-normal text-ink-muted @max-[8rem]:hidden"
					>
						{film.year}
					</span>{/if}
			</span>
		</div>
	{/if}
</div>
