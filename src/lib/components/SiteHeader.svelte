<script lang="ts">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';
	import Sheet from './Sheet.svelte';
	import { siteLinks } from '../site-links';

	let {
		currentPath = '/',
		account,
		signInHref = '/login'
	}: { currentPath?: string; account?: Snippet; signInHref?: string } = $props();

	// The phone's bottom bar has room for five, More included: there, Movies and TV Shows are the switch at the top of Home.
	const links: { href: string; label: string; icon?: IconName }[] = [
		{ href: '/', label: 'Home', icon: 'home' },
		{ href: '/movies', label: 'Movies' },
		{ href: '/tv', label: 'TV Shows' },
		{ href: '/discover', label: 'Discover', icon: 'grid' },
		{ href: '/franchises', label: 'Franchises', icon: 'layers' },
		{ href: '/library', label: 'Library', icon: 'bookmark' }
	];
	const current = (href: string) =>
		currentPath === href || (href !== '/' && currentPath.startsWith(href + '/'));
	/** On a phone, Movies and TV Shows are part of Home. */
	const onHome = $derived(['/', '/movies', '/tv'].includes(currentPath));
	const currentBelow = (href: string) => (href === '/' ? onHome : current(href));

	const onMore = $derived(siteLinks.some((l) => l.href === currentPath));
	let more = $state<HTMLDialogElement>();

	// Clear over the hero, a dark glass bar once content scrolls beneath it.
	let y = $state(0);

	/** "/" opens search from anywhere that is not a text field. */
	function shortcut(e: KeyboardEvent) {
		if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
		if ((e.target as HTMLElement).closest('input, textarea, select, dialog, [contenteditable]'))
			return;
		e.preventDefault();
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
		void goto('/search');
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
		<a
			href="/"
			class="inline-flex min-h-11 min-w-11 shrink-0 items-center"
			aria-label="MovieLoom, home"
		>
			<img src="/favicon.svg" alt="" width="37" height="40" class="h-10 w-auto" />
		</a>

		<nav aria-label="Primary" class="hidden items-center gap-1 lg:flex">
			{#each links as l (l.href)}
				<a
					href={l.href}
					aria-current={current(l.href) ? 'page' : undefined}
					class="group inline-flex min-h-11 items-center rounded-full text-sm font-semibold whitespace-nowrap text-ink-soft/80 no-underline transition-colors duration-(--duration-fast) hover:text-ink aria-[current=page]:text-ink"
				>
					<!-- The link stays 44px tall to click; only the pill drawn in it is slimmer. -->
					<span
						class="inline-flex h-9 items-center rounded-full px-3.5 group-aria-[current=page]:bg-ink/14"
					>
						{l.label}
					</span>
				</a>
			{/each}
		</nav>

		<div class="ml-auto flex items-center gap-2">
			<a
				href="/ask"
				aria-label="Ask MovieLoom"
				title="Ask MovieLoom"
				aria-current={current('/ask') ? 'page' : undefined}
				class="grid size-11 place-items-center rounded-full text-ink hover:bg-ink/12 aria-[current=page]:bg-ink/14"
			>
				<Icon name="ask" size={22} />
			</a>
			<a
				href="/search"
				title="Search"
				aria-label="Search"
				aria-current={current('/search') ? 'page' : undefined}
				class="grid size-11 place-items-center rounded-full text-ink hover:bg-ink/12 aria-[current=page]:bg-ink/14"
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

<!-- Thumb-reach nav on small screens. -->
<nav
	aria-label="Primary, mobile"
	class="fixed inset-x-0 bottom-0 z-40 grid auto-cols-fr grid-flow-col bg-canvas/85 pb-[env(safe-area-inset-bottom)] shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] backdrop-blur-xl lg:hidden"
>
	{#each links as l (l.href)}
		{#if l.icon}
			<a
				href={l.href}
				aria-current={currentBelow(l.href) ? 'page' : undefined}
				class="grid min-h-14 place-items-center content-center gap-1 text-2xs font-semibold text-ink-muted no-underline aria-[current=page]:text-ink"
			>
				<Icon name={l.icon} size={21} filled={currentBelow(l.href) && l.icon !== 'layers'} />
				{l.label}
			</a>
		{/if}
	{/each}
	<button
		type="button"
		aria-haspopup="dialog"
		onclick={() => more?.showModal()}
		class="grid min-h-14 place-items-center content-center gap-1 text-2xs font-semibold {onMore
			? 'text-ink'
			: 'text-ink-muted'}"
	>
		<Icon name="menu" size={21} />
		More
	</button>
</nav>

<!-- The footer's links, which small screens do without. -->
<Sheet bind:dlg={more} title="More">
	<nav aria-label="About MovieLoom" class="-mx-3">
		<ul class="grid gap-1">
			{#each siteLinks as l (l.href)}
				<li>
					<a
						href={l.href}
						aria-current={current(l.href) ? 'page' : undefined}
						onclick={() => more?.close()}
						class="flex min-h-12 items-center justify-between rounded-md px-3 font-semibold no-underline hover:bg-ink/8 aria-[current=page]:bg-ink/12"
					>
						{l.label}
						<span class="text-ink-muted"><Icon name="chevron-right" size={16} /></span>
					</a>
				</li>
			{/each}
		</ul>
	</nav>
	<p class="mt-4 text-xs text-ink-muted">© {new Date().getFullYear()} MovieLoom</p>
</Sheet>
