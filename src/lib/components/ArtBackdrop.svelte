<script lang="ts">
	import { artSrcset } from '../art.ts';
	import { onImageError } from '../ui/attach.ts';
	// A banner background: the film's backdrop when there is one, otherwise a drawn dark-red gradient (picked from the
	// seed, so each collection keeps its own). A backdrop that fails to load falls back to the same gradient.
	let {
		src,
		seed,
		sizes = '(min-width: 1024px) 22vw, (min-width: 640px) 38vw, 70vw',
		priority = false,
		class: extra = ''
	}: {
		src: string | null;
		seed: string;
		sizes?: string;
		/** The first picture of a page: fetched at once. */
		priority?: boolean;
		class?: string;
	} = $props();

	const FILLS = [
		'linear-gradient(135deg, #1b1b20 0%, #0b0b0d 100%)',
		'linear-gradient(160deg, #111114 0%, #202026 55%, #2a0a0c 100%)',
		'linear-gradient(120deg, #0b0b0d 0%, #1a1316 60%, #17171a 100%)'
	];
	const fill = $derived(FILLS[[...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % FILLS.length]);
	let failed = $state(false);
</script>

<div
	aria-hidden="true"
	class="absolute inset-0 -z-10 overflow-hidden {extra}"
	style:background={fill}
>
	{#if src && !failed}
		<img
			srcset={artSrcset(src, 'backdrop')}
			{sizes}
			{src}
			alt=""
			width="1280"
			height="720"
			loading={priority ? undefined : 'lazy'}
			fetchpriority={priority ? 'high' : undefined}
			decoding="async"
			referrerpolicy="no-referrer"
			{@attach onImageError(() => (failed = true))}
			class="size-full object-cover"
		/>
	{/if}
</div>
