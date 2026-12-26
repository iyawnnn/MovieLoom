<script lang="ts">
	import type { FilmSummary } from '../types';
	import Icon from '../ui/Icon.svelte';

	// Posters are 2:3, backdrops ("landscape" cards) 16:9. width/height are the intrinsic size of the largest cached thumb, they reserve space (no layout shift).
	let {
		film,
		priority = false,
		defer = false,
		kind = 'poster',
		decorative = false,
		sizes = kind === 'backdrop'
			? '(min-width: 1024px) 18rem, 62vw'
			: '(min-width: 1024px) 14rem, 40vw',
		srcset,
		lqip,
		class: extra = ''
	}: {
		film: Pick<FilmSummary, 'title' | 'year' | 'posterUrl'> & { backdropUrl?: string | null };
		/** poster (2:3, default) or backdrop (16:9, a landscape card). A missing image becomes the title on a dark panel. */
		kind?: 'poster' | 'backdrop';
		/** The caption beside it already names the film: empty alt text, placeholder hidden from assistive tech. */
		decorative?: boolean;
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

	const src = $derived(kind === 'backdrop' ? film.backdropUrl : film.posterUrl);
	const dims = $derived(kind === 'backdrop' ? { w: 640, h: 360 } : { w: 342, h: 513 });
	const label = $derived(film.year ? `${film.title} (${film.year})` : film.title);
	let loaded = $state(false);
	// A poster that fails (host down, blocked, deleted) falls back to the typographic placeholder, never a broken icon.
	let failed = $state(false);
	// The image proxy answers 503 "try again shortly" when many images are cold at once (a first visit to a busy page), and the
	// answer is not cached; ask again twice, a few seconds apart, while the placeholder shows.
	let attempt = $state(0);
	const RETRY_MS = [4000, 12000];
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
		const broke = () => {
			failed = true; // the placeholder shows at once; a retry may replace it
			const wait = RETRY_MS[attempt];
			if (wait !== undefined)
				setTimeout(() => {
					attempt += 1; // a new attempt re-creates the <img>
					failed = false;
				}, wait);
		};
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
	class="@container relative w-full overflow-hidden rounded-md bg-raised {kind === 'backdrop'
		? 'aspect-video'
		: 'aspect-[2/3]'} {extra}"
	style:background-image={lqip && !loaded ? `url("${lqip}")` : undefined}
	style:background-size="cover"
>
	{#if src && !near}
		<!-- Waiting to scroll into range: an empty frame the size of the poster, so nothing shifts when it loads. -->
		<div class="size-full"></div>
		<!-- Without JavaScript nothing would ever scroll it into range. -->
		<noscript>
			<img
				{src}
				alt={decorative ? '' : `${label} ${kind === 'backdrop' ? 'still' : 'poster'}`}
				width={dims.w}
				height={dims.h}
				loading="lazy"
				class="absolute inset-0 size-full object-cover"
			/>
		</noscript>
	{:else if src && !failed}
		{#key attempt}
			<img
				bind:this={img}
				{src}
				{srcset}
				{sizes}
				alt={decorative ? '' : `${label} ${kind === 'backdrop' ? 'still' : 'poster'}`}
				width={dims.w}
				height={dims.h}
				loading={priority ? undefined : 'lazy'}
				fetchpriority={priority ? 'high' : undefined}
				decoding="async"
				class="size-full object-cover transition-opacity duration-(--duration-base) {loaded || !lqip
					? 'opacity-100'
					: 'opacity-0'}"
			/>
		{/key}
	{:else}
		<!-- Generated placeholder: a dark panel with the film mark, the title is the poster. -->
		<div
			role={decorative ? undefined : 'img'}
			aria-hidden={decorative ? 'true' : undefined}
			aria-label={decorative
				? undefined
				: `${label}, no ${kind === 'backdrop' ? 'image' : 'poster'} available`}
			class="placeholder grid size-full content-between p-3 text-left @max-[8rem]:p-1.5 {kind ===
			'backdrop'
				? 'content-center'
				: ''}"
		>
			<span class="text-ink-muted/60 @max-[8rem]:hidden"><Icon name="film" size={22} /></span>
			<span
				class="text-base leading-tight font-bold [overflow-wrap:anywhere] text-ink @max-[14rem]:text-sm @max-[8rem]:text-xs"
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

<style>
	.placeholder {
		background:
			linear-gradient(160deg, rgb(255 255 255 / 0.05), transparent 45%),
			linear-gradient(to bottom, #17171a, #111114);
	}
</style>
