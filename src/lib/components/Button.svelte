<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Props = {
		variant?: 'primary' | 'secondary' | 'ghost';
		href?: string;
		children: Snippet;
		class?: string;
	} & Omit<HTMLButtonAttributes, 'children' | 'class'> &
		Omit<HTMLAnchorAttributes, 'children' | 'type' | 'class'>;

	let { variant = 'secondary', href, children, class: extra = '', ...rest }: Props = $props();

	const base =
		'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md px-5 text-sm font-semibold no-underline transition-colors duration-(--duration-fast) disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:opacity-50';
	const variants = {
		primary: 'bg-accent-deep text-accent-ink hover:brightness-110',
		secondary: 'border border-line-strong bg-surface text-ink hover:bg-raised',
		ghost: 'text-ink hover:bg-raised'
	};
	const cls = $derived(`${base} ${variants[variant]} ${extra}`);
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- callers pass already resolved or external hrefs -->
{#if href}
	<a {href} class={cls} {...rest as HTMLAnchorAttributes}>{@render children()}</a>
{:else}
	<button type="button" class={cls} {...rest as HTMLButtonAttributes}>{@render children()}</button>
{/if}
