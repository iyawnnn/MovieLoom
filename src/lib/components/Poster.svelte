<script lang="ts">
	import type { FilmSummary } from '../types';
	import { artFallback, artSrcset } from '../art.ts';
	import { onImageError } from '../ui/attach.ts';
	import Icon from '../ui/Icon.svelte';

	// Posters are 2:3, backdrops ("landscape" cards) 16:9. width/height are intrinsic sizes: they reserve space (no layout shift).
	let {
		film,
		priority = false,
		defer = false,
		kind = 'poster',
		decorative = false,
		sizes = kind === 'backdrop'
			? '(min-width: 1024px) 22vw, (min-width: 640px) 38vw, 70vw'
			: '(min-width: 1024px) 14rem, 40vw',
		class: extra = ''
	}: {
		film: Pick<FilmSummary, 'title' | 'year' | 'posterUrl'> &
			Partial<Pick<FilmSummary, 'id' | 'backdropUrl' | 'cardUrl'>>;
		/** poster (2:3, default) or backdrop (16:9). A film without a still shows its whole poster on a blurred copy of itself. */
		kind?: 'poster' | 'backdrop';
		/** The caption beside it already names the film: empty alt text, placeholder hidden from assistive tech. */
		decorative?: boolean;
		/** The LCP poster: eager, high priority. Everything else lazy. */
		priority?: boolean;
		/** Request the image only once the poster is within 300px of the viewport (sideways shelves, where native lazy loading fetches far too many). */
		defer?: boolean;
		sizes?: string;
		class?: string;
	} = $props();

	const main = $derived(kind === 'backdrop' ? film.cardUrl || film.backdropUrl : film.posterUrl);
	const dims = $derived(kind === 'backdrop' ? { w: 780, h: 439 } : { w: 500, h: 750 });
	const label = $derived(film.year ? `${film.title} (${film.year})` : film.title);
	const alt = $derived(decorative ? '' : `${label} ${kind === 'backdrop' ? 'still' : 'poster'}`);

	// What to load, in turn, and how long to wait before each: the image itself, then our own copy of it (/art). That route
	// answers 503 "try again shortly" when many images are cold at once, so it is asked again a few seconds apart.
	const tries = $derived.by(() => {
		if (!main) return [];
		const own = artFallback(main, film.id, kind);
		return own
			? [
					{ url: main, wait: 0 },
					{ url: own, wait: 0 },
					{ url: own, wait: 5000 }
				]
			: [0, 4000, 12000].map((wait) => ({ url: main, wait }));
	});
	let step = $state(0);
	// Shown while waiting for a retry and after the last one: never a broken-image icon.
	let failed = $state(false);
	const src = $derived(failed ? undefined : tries[step]?.url);
	let posterFailed = $state(false);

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
	// An inline onerror attribute would be blocked by the CSP (no script-src-attr), so listen from script instead.
	$effect(() => {
		const el = img;
		if (!el) return;
		const broke = () => {
			const next = tries[step + 1];
			failed = true;
			if (!next) return;
			setTimeout(() => {
				step += 1;
				failed = false;
			}, next.wait);
		};
		// Already failed before hydration: the event has passed.
		if (el.complete && el.naturalWidth === 0) broke();
		else el.addEventListener('error', broke);
		return () => el.removeEventListener('error', broke);
	});
</script>

<div
	bind:this={frame}
	class="@container relative w-full overflow-hidden rounded-md bg-raised {kind === 'backdrop'
		? 'aspect-video'
		: 'aspect-[2/3]'} {extra}"
>
	{#if main && !near}
		<!-- Waiting to scroll into range: an empty frame the size of the image, so nothing shifts when it loads. -->
		<div class="size-full"></div>
		<!-- Without JavaScript nothing would ever scroll it into range. -->
		<noscript>
			<img
				src={main}
				{alt}
				width={dims.w}
				height={dims.h}
				loading="lazy"
				referrerpolicy="no-referrer"
				class="absolute inset-0 size-full object-cover"
			/>
		</noscript>
	{:else if src}
		{#key step}
			<img
				bind:this={img}
				srcset={artSrcset(src, kind)}
				{sizes}
				{src}
				{alt}
				width={dims.w}
				height={dims.h}
				loading={priority ? undefined : 'lazy'}
				fetchpriority={priority ? 'high' : undefined}
				decoding="async"
				referrerpolicy="no-referrer"
				class="size-full object-cover"
			/>
		{/key}
	{:else if kind === 'backdrop' && film.posterUrl && !posterFailed}
		<!-- No still: the whole poster, never stretched, over a blurred copy of itself. -->
		<img
			src={film.posterUrl}
			alt=""
			width="500"
			height="750"
			loading="lazy"
			decoding="async"
			referrerpolicy="no-referrer"
			class="absolute inset-0 size-full scale-125 object-cover opacity-60 blur-xl"
		/>
		<img
			src={film.posterUrl}
			{alt}
			width="500"
			height="750"
			loading="lazy"
			decoding="async"
			referrerpolicy="no-referrer"
			{@attach onImageError(() => (posterFailed = true))}
			class="absolute inset-0 size-full object-contain"
		/>
	{:else}
		<!-- No artwork at all: a dark panel where the title is the poster. -->
		<div
			role={decorative ? undefined : 'img'}
			aria-hidden={decorative ? 'true' : undefined}
			aria-label={decorative
				? undefined
				: `${label}, no ${kind === 'backdrop' ? 'image' : 'poster'} available`}
			class="placeholder grid size-full content-between p-3 text-left @max-[8rem]:p-1.5"
		>
			<span class="text-ink-muted/60 @max-[8rem]:hidden"><Icon name="film" size={22} /></span>
			<span
				class="text-base leading-tight font-bold [overflow-wrap:anywhere] text-ink @max-[14rem]:text-sm @max-[8rem]:text-xs"
			>
				{film.title}
				{#if film.year}<span
						class="mt-1 block text-xs font-normal text-ink-muted @max-[8rem]:hidden"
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
			linear-gradient(160deg, rgb(255 255 255 / 0.06), transparent 45%), var(--color-raised);
	}
</style>
