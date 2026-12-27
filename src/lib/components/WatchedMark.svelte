<script lang="ts">
	import Icon from '../ui/Icon.svelte';
	// The corner mark on a poster the viewer has seen. The parent is the positioned poster.
</script>

<span
	class="pointer-events-none absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-ink text-canvas shadow-lift"
>
	<Icon name="check" size={16} filled /><span class="sr-only">Watched</span>
</span>
