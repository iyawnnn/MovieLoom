<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { tick } from 'svelte';
	import { authClient } from '../auth-client';
	import { clearChatSession } from '../chat-session';
	import Icon from '../ui/Icon.svelte';

	let { user }: { user: { name: string; image: string | null } } = $props();
	const menuId = $props.id();
	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();
	let trigger: HTMLButtonElement | undefined = $state();

	const initial = $derived(user.name.trim().charAt(0).toUpperCase() || '?');
	const items = () => [...(root?.querySelectorAll<HTMLElement>('[data-menu-item]') ?? [])];

	async function show(last = false) {
		open = true;
		await tick();
		const list = items();
		(last ? list.at(-1) : list[0])?.focus();
	}
	function close(refocus = false) {
		open = false;
		if (refocus) trigger?.focus();
	}
	// Disclosure pattern: Tab walks the links, Escape closes and returns focus, arrows are a shortcut.
	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			e.preventDefault();
			close(true);
			return;
		}
		if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
		if (e.target === trigger) {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				void show(e.key === 'ArrowUp');
			}
			return;
		}
		if (!open) return;
		e.preventDefault();
		const list = items();
		const at = list.indexOf(document.activeElement as HTMLElement);
		const next =
			e.key === 'Home'
				? 0
				: e.key === 'End'
					? list.length - 1
					: (at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
		list[next]?.focus();
	}

	async function signOut() {
		close();
		clearChatSession(); // the assistant chat belongs to this account and this tab
		await authClient.signOut();
		await invalidateAll();
		await goto('/'); // eslint-disable-line svelte/no-navigation-without-resolve -- no base path
	}
</script>

<svelte:window
	onclick={(e: MouseEvent) => {
		if (open && root && !root.contains(e.target as Node)) close();
	}}
/>

<!-- eslint-disable svelte/no-navigation-without-resolve -- fixed internal routes, no base path -->
<!-- The keydown handler only adds arrow-key shortcuts; every item is also reachable with Tab. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={root}
	class="relative"
	{onkeydown}
	onfocusout={(e) => {
		// Tab out of the menu closes it; focus moving to another item inside does not.
		if (open && !root?.contains(e.relatedTarget as Node | null)) close();
	}}
>
	<button
		bind:this={trigger}
		type="button"
		aria-expanded={open}
		aria-controls={open ? menuId : undefined}
		aria-label="Account menu for {user.name}"
		onclick={() => (open ? close() : void show())}
		class="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full ring-1 ring-ink/20 hover:ring-ink/50"
	>
		{#if user.image}
			<img
				src={user.image}
				alt=""
				width="36"
				height="36"
				referrerpolicy="no-referrer"
				class="size-8 rounded-full object-cover"
			/>
		{:else}
			<span
				class="grid size-8 place-items-center rounded-full bg-accent-deep text-sm font-bold text-accent-ink"
			>
				{initial}
			</span>
		{/if}
	</button>
	{#if open}
		<!-- Links and the button close the menu on activation (the layout survives navigation, so it would stay open). -->
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<div
			id={menuId}
			onclick={() => close()}
			class="absolute right-0 z-50 mt-2 grid w-52 gap-1 rounded-lg bg-raised p-1.5 shadow-pop"
		>
			<p class="truncate px-3 py-1 text-xs text-ink-muted">{user.name}</p>
			<a
				data-menu-item
				href="/library"
				class="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold no-underline hover:bg-ink/10"
			>
				<Icon name="bookmark" size={18} /> Library
			</a>
			<a
				data-menu-item
				href="/account"
				class="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-semibold no-underline hover:bg-ink/10"
			>
				<Icon name="user" size={18} /> Account
			</a>
			<button
				data-menu-item
				type="button"
				onclick={signOut}
				class="flex min-h-11 items-center rounded-md px-3 text-left text-sm font-semibold hover:bg-ink/10"
			>
				Sign out
			</button>
		</div>
	{/if}
</div>
