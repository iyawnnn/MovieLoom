<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../ui/Icon.svelte';

	let { title, description, actions }: { title: string; description?: string; actions?: Snippet } =
		$props();
</script>

<div
	role="alert"
	class="border-line-strong bg-surface mx-auto grid max-w-md justify-items-center gap-3 rounded-lg border px-6 py-10 text-center"
>
	<span class="text-danger"><Icon name="alert" size={36} /></span>
	<h2 class="text-xl">{title}</h2>
	{#if description}<p class="text-ink-muted">{description}</p>{/if}
	{#if actions}<div class="mt-2 flex flex-wrap justify-center gap-3">{@render actions()}</div>{/if}
</div>
