<script lang="ts">
	import { onImageError } from '../ui/attach.ts';

	// A film's title as its own artwork, or in type when there is none. Goes inside the page's <h1>. One film per instance:
	// wrap it in {#key} where the film changes in place.
	let { title, logoUrl }: { title: string; logoUrl: string | null } = $props();
	let broken = $state(false);
	let dark = $state(false);

	// Some title artwork is drawn in black for white posters. Measure it once and turn it white, or it vanishes on the scrim.
	function measure(img: HTMLImageElement) {
		const run = () => (dark = isDark(img));
		if (img.complete) run();
		else img.addEventListener('load', run, { once: true });
		return () => img.removeEventListener('load', run);
	}
	function isDark(img: HTMLImageElement) {
		try {
			const c = document.createElement('canvas');
			c.width = c.height = 32;
			const g = c.getContext('2d')!;
			g.drawImage(img, 0, 0, 32, 32);
			const px = g.getImageData(0, 0, 32, 32).data;
			let light = 0;
			let n = 0;
			for (let i = 0; i < px.length; i += 4)
				if (px[i + 3] > 128) {
					light += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
					n++;
				}
			return n > 0 && light / n < 60;
		} catch {
			return false; // an unreadable image keeps its own colours
		}
	}
</script>

{#if logoUrl && !broken}
	<img
		src={logoUrl}
		alt={title}
		width="500"
		height="200"
		crossorigin="anonymous"
		referrerpolicy="no-referrer"
		{@attach measure}
		{@attach onImageError(() => (broken = true))}
		class="h-auto max-h-24 w-auto max-w-[min(17rem,80%)] object-contain object-left drop-shadow-[0_4px_18px_rgb(0_0_0/0.55)] sm:max-h-36 sm:max-w-[23rem] xl:max-h-44 xl:max-w-[27rem] {dark
			? 'brightness-0 invert'
			: ''}"
	/>
{:else}
	<span
		class="block text-display leading-none font-bold tracking-tight [overflow-wrap:anywhere] [text-shadow:0_4px_24px_rgb(0_0_0/0.55)]"
	>
		{title}
	</span>
{/if}
