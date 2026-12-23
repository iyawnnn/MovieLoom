<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';

	let {
		currentPath = '/',
		query = '',
		account,
		signInHref = '/login'
	}: { currentPath?: string; query?: string; account?: Snippet; signInHref?: string } = $props();

	const links: { href: string; label: string; icon: IconName }[] = [
		{ href: '/browse', label: 'Browse', icon: 'film' },
		{ href: '/series', label: 'Series', icon: 'play' },
		{ href: '/ask', label: 'Ask', icon: 'search' },
		{ href: '/library', label: 'Library', icon: 'bookmark' }
	];
	const current = (href: string) => currentPath === href || currentPath.startsWith(href + '/');
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured and these routes belong to later checkpoints, so typed resolve() has no route ids yet -->
<header class="sticky top-0 z-40 border-b border-line bg-canvas/95 backdrop-blur-sm">
	<div class="page-x flex flex-wrap items-center gap-x-6 gap-y-2 py-2.5">
		<a
			href="/"
			class="title-display -mx-1 inline-flex min-h-11 items-center px-1 text-2xl tracking-tight no-underline"
			aria-label="MovieLoom, home"
		>
			Movie<span class="text-amber">Loom</span>
		</a>

		<nav aria-label="Primary" class="hidden items-center gap-1 md:flex">
			{#each links as l (l.href)}
				<a
					href={l.href}
					aria-current={current(l.href) ? 'page' : undefined}
					class="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold no-underline hover:bg-raised aria-[current=page]:text-amber-strong aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8"
				>
					{l.label}
				</a>
			{/each}
		</nav>

		<form
			action="/search"
			method="GET"
			role="search"
			class="order-last flex min-w-0 basis-full items-center md:order-none md:ml-auto md:basis-72"
		>
			<label for="site-search" class="sr-only">Search films and series</label>
			<div class="relative w-full">
				<span
					class="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-ink-muted"
				>
					<Icon name="search" size={18} />
				</span>
				<input
					id="site-search"
					name="q"
					type="search"
					value={query}
					placeholder="Search films and series"
					autocomplete="off"
					enterkeyhint="search"
					class="h-11 w-full rounded-md border border-line-strong bg-surface pr-3 pl-10 text-base text-ink placeholder:text-ink-muted"
				/>
			</div>
			<button type="submit" class="sr-only">Search</button>
		</form>

		<div class="ml-auto flex items-center md:ml-0">
			{#if account}
				{@render account()}
			{:else}
				<a
					href={signInHref}
					class="inline-flex min-h-11 items-center gap-2 rounded-md border border-line-strong px-4 text-sm font-semibold no-underline hover:bg-raised"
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
			class="grid min-h-14 place-items-center content-center gap-0.5 text-xs font-semibold no-underline aria-[current=page]:text-amber-strong"
		>
			<Icon name={l.icon} filled={current(l.href)} />
			{l.label}
		</a>
	{/each}
</nav>
