<script lang="ts">
	import { fade } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import { artSize } from '../art.ts';

	// The colours of the film on screen, spilled over the whole page: its own artwork, tiny and blurred, behind everything.
	// Dimmed enough that the palest poster still leaves muted text above 4.5:1.
	let { src }: { src: string | null | undefined } = $props();
	const small = $derived(src ? artSize(src, 300) : null);
	const fading = $derived({ duration: prefersReducedMotion.current ? 0 : 1000 });
</script>

<div aria-hidden="true" class="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
	{#each small ? [small] : [] as url (url)}
		<div class="absolute inset-0" transition:fade={fading}>
			<img
				src={url}
				alt=""
				width="300"
				height="169"
				decoding="async"
				fetchpriority="low"
				referrerpolicy="no-referrer"
				class="glow absolute -inset-[12%] size-[124%] max-w-none object-cover"
			/>
		</div>
	{/each}
	<div class="absolute inset-0 bg-linear-to-b from-transparent to-canvas/60"></div>
</div>

<style>
	.glow {
		filter: blur(72px) saturate(1.5) brightness(0.45);
		opacity: 0.5;
	}
</style>
