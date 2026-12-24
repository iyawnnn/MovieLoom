<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../ui/Icon.svelte';
	import SearchBox from './SearchBox.svelte';
	import type { IconName } from '../ui/icons.ts';

	let {
		currentPath = '/',
		query = '',
		account,
		signInHref = '/login'
	}: { currentPath?: string; query?: string; account?: Snippet; signInHref?: string } = $props();

	const links: { href: string; label: string; icon: IconName }[] = [
		{ href: '/browse', label: 'Browse', icon: 'film' },
		{ href: '/franchises', label: 'Franchises', icon: 'play' },
		{ href: '/ask', label: 'Ask', icon: 'search' },
		{ href: '/library', label: 'Library', icon: 'bookmark' }
	];
	const current = (href: string) => currentPath === href || currentPath.startsWith(href + '/');
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured and these routes belong to later checkpoints, so typed resolve() has no route ids yet -->
<header class="border-white/10 sticky top-0 z-40 border-b bg-canvas/95 backdrop-blur-sm">
	<div class="page-x flex flex-wrap items-center gap-x-4 gap-y-2 py-2 lg:gap-x-6">
		<a
			href="/"
			class="-mx-1 inline-flex min-h-11 items-center px-1 no-underline"
			aria-label="MovieLoom, home"
		>
			<img src="/LOGO.svg" alt="" width="144" height="40" class="h-10 w-auto" />
		</a>

		<nav aria-label="Primary" class="hidden items-center gap-1 md:flex">
			{#each links as l (l.href)}
				<a
					href={l.href}
					aria-current={current(l.href) ? 'page' : undefined}
					class="inline-flex min-h-11 items-center border-b-2 border-transparent px-3 text-base font-semibold text-ink no-underline hover:text-accent-strong aria-[current=page]:border-accent"
				>
					{l.label}
				</a>
			{/each}
		</nav>

		<div
			class="order-last min-w-0 basis-full md:order-none md:ml-auto md:max-w-80 md:min-w-44 md:flex-1 md:basis-0"
		>
			<SearchBox {query} />
		</div>

		<div class="ml-auto flex items-center md:ml-0">
			{#if account}
				{@render account()}
			{:else}
				<a
					href={signInHref}
					class="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong px-4 text-sm font-semibold no-underline hover:bg-raised"
				>
					<Icon name="user" size={18} /> Sign in
				</a>
			{/if}
		</div>
	</div>
</header>

<!-- Thumb-reach nav on small screens. -->
<nav
	aria-label="Primary, mobile"
	class="fixed inset-x-0 bottom-0 z-40 grid auto-cols-fr grid-flow-col border-t border-line bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
>
	{#each links as l (l.href)}
		<a
			href={l.href}
			aria-current={current(l.href) ? 'page' : undefined}
			class="grid min-h-14 place-items-center content-center gap-0.5 text-xs font-semibold no-underline aria-[current=page]:text-accent-strong"
		>
			<Icon name={l.icon} filled={current(l.href)} />
			{l.label}
		</a>
	{/each}
</nav>
