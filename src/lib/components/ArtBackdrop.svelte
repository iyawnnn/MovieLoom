<script lang="ts">
	// A banner background: the film's backdrop when there is one, otherwise a drawn dark-red gradient (picked from the
	// seed, so each collection keeps its own). A backdrop that fails to load falls back to the same gradient.
	let {
		src,
		seed,
		class: extra = ''
	}: { src: string | null; seed: string; class?: string } = $props();

	const FILLS = [
		'linear-gradient(135deg, #1c1c1c 0%, #3a0b0b 100%)',
		'linear-gradient(160deg, #141414 0%, #2b2b2b 55%, #4a1010 100%)',
		'linear-gradient(120deg, #0f0f0f 0%, #2a0d0d 60%, #1f1f1f 100%)'
	];
	const fill = $derived(FILLS[[...seed].reduce((a, c) => a + c.charCodeAt(0), 0) % FILLS.length]);
	let failed = $state(false);
	let img = $state<HTMLImageElement>();
	// An image that failed before hydration never fires its error event again, so look at its state once.
	$effect(() => {
		if (img?.complete && img.naturalWidth === 0) failed = true;
	});
</script>

<div
	aria-hidden="true"
	class="absolute inset-0 -z-10 overflow-hidden {extra}"
	style:background={fill}
>
	{#if src && !failed}
		<img
			bind:this={img}
			{src}
			alt=""
			width="1280"
			height="720"
			loading="lazy"
			decoding="async"
			onerror={() => (failed = true)}
			class="size-full object-cover"
		/>
	{/if}
</div>
