<script lang="ts">
	import type { HTMLButtonAttributes } from 'svelte/elements';
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';

	// `label` is required: an icon alone is not a name.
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
	class="border-line-strong bg-surface text-ink hover:bg-raised inline-grid size-11 place-items-center rounded-full border transition-colors duration-(--duration-fast) disabled:cursor-not-allowed disabled:opacity-40 {extra}"
	{...rest}
>
	<Icon name={icon} {filled} />
</button>
