<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Props = {
		/** primary: the one main action. secondary: a quiet fill. ghost: text only. */
		variant?: 'primary' | 'secondary' | 'ghost';
		size?: 'md' | 'lg';
		href?: string;
		children: Snippet;
		class?: string;
	} & Omit<HTMLButtonAttributes, 'children' | 'class'> &
		Omit<HTMLAnchorAttributes, 'children' | 'type' | 'class'>;

	let {
		variant = 'secondary',
		size = 'md',
		href,
		children,
		class: extra = '',
		...rest
	}: Props = $props();

	const base =
		'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md font-bold no-underline transition-colors duration-(--duration-fast) disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:opacity-50';
	const sizes = { md: 'px-4 text-sm', lg: 'min-h-12 px-6 text-base' };
	const variants = {
		primary: 'bg-accent-deep text-accent-ink hover:bg-accent',
		secondary: 'bg-ink/10 text-ink hover:bg-ink/20',
		ghost: 'text-ink hover:bg-ink/10'
	};
	const cls = $derived(`${base} ${sizes[size]} ${variants[variant]} ${extra}`);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- callers pass already resolved or external hrefs -->
{#if href}
	<a {href} class={cls} {...rest as HTMLAnchorAttributes}>{@render children()}</a>
{:else}
	<button type="button" class={cls} {...rest as HTMLButtonAttributes}>{@render children()}</button>
{/if}
