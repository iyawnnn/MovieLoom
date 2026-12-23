<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../ui/Icon.svelte';

	let { title, description, actions }: { title: string; description?: string; actions?: Snippet } =
		$props();
</script>

<div class="mx-auto grid max-w-md justify-items-center gap-3 px-4 py-16 text-center">
	<span class="text-ink-muted"><Icon name="film" size={40} /></span>
	<h2 class="text-xl">{title}</h2>
	{#if description}<p class="text-ink-muted">{description}</p>{/if}
	{#if actions}<div class="mt-2 flex flex-wrap justify-center gap-3">{@render actions()}</div>{/if}
</div>
