<script lang="ts">
	import type { Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import Icon from '../ui/Icon.svelte';
	import SearchBox from './SearchBox.svelte';
	import type { IconName } from '../ui/icons.ts';

	let {
		currentPath = '/',
		account,
		signInHref = '/login'
	}: { currentPath?: string; account?: Snippet; signInHref?: string } = $props();

	const links: { href: string; label: string; icon: IconName }[] = [
		{ href: '/', label: 'Home', icon: 'home' },
		{ href: '/browse', label: 'Browse', icon: 'grid' },
		{ href: '/franchises', label: 'Franchises', icon: 'layers' },
		{ href: '/ask', label: 'Ask', icon: 'chat' },
		{ href: '/library', label: 'Library', icon: 'bookmark' }
	];
	const current = (href: string) =>
		currentPath === href || (href !== '/' && currentPath.startsWith(href + '/'));

	// Clear over the hero, a dark glass bar once content scrolls beneath it.
	let y = $state(0);
	let search = $state<HTMLDialogElement>();
	const openSearch = () => search?.showModal();
	afterNavigate(() => search?.close());

	/** "/" opens search from anywhere that is not a text field. */
	function shortcut(e: KeyboardEvent) {
		if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
		if ((e.target as HTMLElement).closest('input, textarea, select, dialog, [contenteditable]'))
			return;
		e.preventDefault();
		openSearch();
	}
</script>

<svelte:window bind:scrollY={y} onkeydown={shortcut} />

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured, so typed resolve() adds nothing -->
<header
	class="sticky top-0 z-40 transition-[background-color] duration-(--duration-base) {y > 16
		? 'bg-canvas/80 backdrop-blur-xl'
		: ''}"
>
	<div class="page-x flex h-(--header-h) items-center gap-3 lg:gap-7">
		<a href="/" class="inline-flex min-h-11 shrink-0 items-center" aria-label="MovieLoom, home">
			<img src="/LOGO.svg" alt="" width="144" height="40" class="h-8 w-auto" />
		</a>

		<nav aria-label="Primary" class="hidden items-center gap-1 lg:flex">
			{#each links as l (l.href)}
				<a
					href={l.href}
					aria-current={current(l.href) ? 'page' : undefined}
					class="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold text-ink-soft/80 no-underline transition-colors duration-(--duration-fast) hover:text-ink aria-[current=page]:bg-ink/14 aria-[current=page]:text-ink"
				>
					{l.label}
				</a>
			{/each}
		</nav>

		<div class="ml-auto flex items-center gap-2">
			<!-- A link, so search still works before or without JavaScript. -->
			<a
				href="/search"
				aria-label="Search"
				onclick={(e) => {
					if (e.metaKey || e.ctrlKey || e.shiftKey) return;
					e.preventDefault();
					openSearch();
				}}
				class="grid size-11 place-items-center rounded-full text-ink hover:bg-ink/12"
			>
				<Icon name="search" size={21} />
			</a>
			{#if account}
				{@render account()}
			{:else}
				<a
					href={signInHref}
					class="inline-flex min-h-11 items-center rounded-full bg-ink/12 px-4 text-sm font-semibold whitespace-nowrap no-underline hover:bg-ink/20"
				>
					Sign in
				</a>
			{/if}
		</div>
	</div>
</header>

<!-- Search over the page: the picture stays behind it, dimmed. Clicking outside or Escape closes it. -->
<dialog
	bind:this={search}
	aria-label="Search"
	onclick={(e) => {
		if (e.target === search) search?.close();
	}}
	class="search fixed inset-x-0 top-0 m-0 mx-auto max-h-dvh w-full max-w-2xl overflow-visible bg-transparent p-3 text-ink backdrop:bg-canvas/80 backdrop:backdrop-blur-md sm:top-[10dvh]"
>
	<SearchBox onleave={() => search?.close()} />
</dialog>

<!-- Thumb-reach nav on small screens. -->
<nav
	aria-label="Primary, mobile"
	class="fixed inset-x-0 bottom-0 z-40 grid auto-cols-fr grid-flow-col bg-canvas/85 pb-[env(safe-area-inset-bottom)] shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] backdrop-blur-xl lg:hidden"
>
	{#each links as l (l.href)}
		<a
			href={l.href}
			aria-current={current(l.href) ? 'page' : undefined}
			class="grid min-h-14 place-items-center content-center gap-1 text-2xs font-semibold text-ink-muted no-underline aria-[current=page]:text-ink"
		>
			<Icon name={l.icon} size={21} filled={current(l.href) && l.icon !== 'layers'} />
			{l.label}
		</a>
	{/each}
</nav>

<style>
	.search[open] {
		animation: drop var(--duration-base) var(--ease-projector);
	}
	@keyframes drop {
		from {
			opacity: 0;
			transform: translateY(-0.75rem);
		}
	}
</style>
