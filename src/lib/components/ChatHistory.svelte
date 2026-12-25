<script lang="ts">
	import type { ChatItem } from '../chat-types';
	import { tick } from 'svelte';
	import Icon from '../ui/Icon.svelte';

	let {
		items,
		currentId,
		loading,
		failed,
		more,
		onselect,
		onnew,
		onrename,
		ondelete,
		onmore
	}: {
		items: ChatItem[];
		currentId: string | null;
		loading: boolean;
		failed: boolean;
		more: boolean;
		onselect: (id: string) => void;
		onnew: () => void;
		onrename: (id: string, title: string) => void | Promise<void>;
		ondelete: (id: string) => void | Promise<void>;
		onmore: () => void;
	} = $props();

	let renaming = $state<string | null>(null);
	let draft = $state('');
	let confirming = $state<string | null>(null);
	let renameInput = $state<HTMLInputElement>();

	async function startRename(c: ChatItem) {
		confirming = null;
		renaming = c.id;
		draft = c.title;
		await tick();
		renameInput?.focus();
		renameInput?.select();
	}
	async function commit() {
		const id = renaming;
		renaming = null;
		const title = draft.trim();
		if (id && title && title !== items.find((c) => c.id === id)?.title) await onrename(id, title);
	}

	const small =
		'inline-flex min-h-9 items-center rounded-md px-2 text-xs font-semibold text-ink-muted hover:bg-raised hover:text-ink';
</script>

<nav aria-label="Saved chats" class="grid content-start gap-2">
	<button
		type="button"
		onclick={onnew}
		class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-semibold text-ink hover:bg-raised"
	>
		<Icon name="plus" size={16} /> New chat
	</button>
	{#if failed}
		<p class="text-sm text-ink-muted" role="status">Your saved chats could not be loaded.</p>
	{:else if loading && !items.length}
		<p class="text-sm text-ink-muted" role="status">Loading your chats…</p>
	{:else if !items.length}
		<p class="text-sm text-ink-muted">
			Chats you start are saved here and follow you to other devices.
		</p>
	{/if}
	<ul class="grid gap-0.5">
		{#each items as c (c.id)}
			<li class="group">
				{#if renaming === c.id}
					<form
						class="flex gap-1"
						onsubmit={(e) => {
							e.preventDefault();
							void commit();
						}}
					>
						<label class="sr-only" for="rename-{c.id}">Chat name</label>
						<input
							id="rename-{c.id}"
							bind:this={renameInput}
							bind:value={draft}
							maxlength="80"
							class="min-h-11 min-w-0 flex-1 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
							onkeydown={(e) => {
								if (e.key === 'Escape') renaming = null;
							}}
						/>
						<button type="submit" class={small}>Save</button>
					</form>
				{:else if confirming === c.id}
					<div
						class="grid gap-2 rounded-md bg-raised p-2 text-sm"
						role="group"
						aria-label="Delete chat"
					>
						<p class="text-ink">Delete “{c.title}”? This cannot be undone.</p>
						<div class="flex gap-2">
							<button
								type="button"
								class="text-black min-h-9 rounded-md bg-danger px-3 font-semibold"
								onclick={() => {
									confirming = null;
									void ondelete(c.id);
								}}
							>
								Delete
							</button>
							<button
								type="button"
								class="min-h-9 rounded-md px-3 text-ink-muted hover:text-ink"
								onclick={() => (confirming = null)}
							>
								Keep
							</button>
						</div>
					</div>
				{:else}
					<div
						class="flex items-center rounded-md hover:bg-raised {c.id === currentId
							? 'bg-raised'
							: ''}"
					>
						<button
							type="button"
							class="min-h-11 min-w-0 flex-1 truncate px-3 text-left text-sm {c.id === currentId
								? 'font-semibold text-ink'
								: 'text-ink-muted group-hover:text-ink'}"
							aria-current={c.id === currentId ? 'true' : undefined}
							onclick={() => onselect(c.id)}
						>
							{c.title}
						</button>
						<button
							type="button"
							class={small}
							aria-label="Rename {c.title}"
							onclick={() => startRename(c)}
						>
							Rename
						</button>
						<button
							type="button"
							class={small}
							aria-label="Delete {c.title}"
							onclick={() => (confirming = c.id)}
						>
							Delete
						</button>
					</div>
				{/if}
			</li>
		{/each}
	</ul>
	{#if more}
		<button
			type="button"
			class="min-h-11 text-sm font-semibold text-ink-muted hover:text-ink"
			onclick={onmore}
		>
			Older chats
		</button>
	{/if}
</nav>
