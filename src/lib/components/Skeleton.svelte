<script lang="ts">
	// Loading placeholder. Hidden from assistive tech: pair with a live region or aria-busy on the parent.
	let {
		shape = 'block',
		class: extra = ''
	}: { shape?: 'poster' | 'line' | 'block'; class?: string } = $props();
	const shapes = { poster: 'aspect-[2/3] w-full', line: 'h-4 w-full', block: 'h-24 w-full' };
</script>

<div
	aria-hidden="true"
	class="animate-pulse-soft rounded-md bg-raised {shapes[shape]} {extra}"
></div>
