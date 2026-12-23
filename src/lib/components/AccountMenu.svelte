<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { authClient } from '../auth-client';
	import Icon from '../ui/Icon.svelte';

	let { user }: { user: { name: string; image: string | null } } = $props();
	let open = $state(false);
	let root: HTMLDetailsElement | undefined = $state();

	const initial = $derived(user.name.trim().charAt(0).toUpperCase() || '?');

	async function signOut() {
		await authClient.signOut();
		await invalidateAll();
		await goto('/'); // eslint-disable-line svelte/no-navigation-without-resolve -- no base path
	}
</script>

<svelte:window
	onclick={(e: MouseEvent) => {
		if (open && root && !root.contains(e.target as Node)) open = false;
	}}
	onkeydown={(e: KeyboardEvent) => {
		if (e.key === 'Escape' && open) {
			open = false;
			root?.querySelector('summary')?.focus();
		}
	}}
/>

<!-- eslint-disable svelte/no-navigation-without-resolve -- fixed internal routes, no base path -->
<details bind:this={root} bind:open class="relative">
	<summary
		class="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-2 rounded-full border border-line-strong pr-1 pl-1 marker:hidden hover:bg-raised"
		aria-label="Account menu for {user.name}"
	>
		{#if user.image}
			<img
				src={user.image}
				alt=""
				width="36"
				height="36"
				referrerpolicy="no-referrer"
				class="size-9 rounded-full object-cover"
			/>
		{:else}
			<span class="grid size-9 place-items-center rounded-full bg-amber font-bold text-amber-ink">
				{initial}
			</span>
		{/if}
	</summary>
	<div
		class="absolute right-0 z-50 mt-2 grid w-52 gap-1 rounded-md border border-line-strong bg-raised p-2 shadow-lift"
	>
		<p class="truncate px-3 py-1 text-sm text-ink-muted">{user.name}</p>
		<a
			href="/library"
			class="flex min-h-11 items-center gap-2 rounded-md px-3 no-underline hover:bg-surface"
		>
			<Icon name="bookmark" size={18} /> Library
		</a>
		<a
			href="/account"
			class="flex min-h-11 items-center gap-2 rounded-md px-3 no-underline hover:bg-surface"
		>
			<Icon name="user" size={18} /> Account
		</a>
		<button
			type="button"
			onclick={signOut}
			class="flex min-h-11 items-center rounded-md px-3 text-left hover:bg-surface"
		>
			Sign out
		</button>
	</div>
</details>
