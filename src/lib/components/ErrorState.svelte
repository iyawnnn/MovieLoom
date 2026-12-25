<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../ui/Icon.svelte';

	let { title, description, actions }: { title: string; description?: string; actions?: Snippet } =
		$props();
</script>

<div
	role="alert"
	class="mx-auto grid max-w-md justify-items-center gap-2 rounded-lg bg-surface px-6 py-8 text-center"
>
	<span class="text-danger"><Icon name="alert" size={28} /></span>
	<h2 class="text-xl">{title}</h2>
	{#if description}<p class="text-sm text-ink-muted">{description}</p>{/if}
	{#if actions}<div class="mt-3 flex flex-wrap justify-center gap-2">{@render actions()}</div>{/if}
</div>
