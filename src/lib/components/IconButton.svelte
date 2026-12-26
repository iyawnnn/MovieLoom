<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';

	// `label` is required: an icon alone is not a name. Translucent, so it reads on a page or over artwork.
	let {
		icon,
		label,
		filled = false,
		class: extra = '',
		...rest
	}: { icon: IconName; label: string; filled?: boolean } & HTMLButtonAttributes = $props();
</script>

<button
	type="button"
	aria-label={label}
	class="inline-grid size-11 place-items-center rounded-full bg-ink/12 text-ink backdrop-blur-sm transition-[background-color,opacity] duration-(--duration-fast) hover:bg-ink/20 disabled:cursor-not-allowed disabled:opacity-35 {extra}"
	{...rest}
>
	<Icon name={icon} {filled} />
</button>
