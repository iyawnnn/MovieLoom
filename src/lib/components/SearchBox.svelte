<script lang="ts">
	import { goto } from '$app/navigation';
	import Icon from '../ui/Icon.svelte';
	import { SuggestClient, type SuggestItem } from '../suggest-client.ts';

	let { query = '' }: { query?: string } = $props();

	// svelte-ignore state_referenced_locally
	let text = $state(query);
	let items = $state<SuggestItem[]>([]);
	let open = $state(false);
	let active = $state(-1);
	const client = new SuggestClient(fetch);
	const listId = 'site-search-list';
	let root: HTMLFormElement | undefined;

	// One extra row at the end always offers the full results page.
	const rows = $derived([
		...items.map((i) => ({ label: i.label, detail: i.detail, href: i.href, kind: i.kind })),
		...(text.trim().length >= 2
			? [
					{
						label: `Search for “${text.trim()}”`,
						detail: '',
						href: `/search?q=${encodeURIComponent(text.trim())}`,
						kind: 'all' as const
					}
				]
			: [])
	]);

	async function onInput() {
		active = -1;
		const q = text.trim();
		if (q.length < 2) {
			items = [];
			open = false;
			client.cancel();
			return;
		}
		open = true;
		items = (await client.query(q)) ?? items; // null: a newer keystroke superseded this one
	}

	function pick(i: number) {
		const row = rows[i];
		if (!row) return;
		open = false;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- no base path is configured
		void goto(row.href);
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			open = false;
			active = -1;
		} else if (e.key === 'ArrowDown' && rows.length) {
			e.preventDefault();
			open = true;
			active = (active + 1) % rows.length;
		} else if (e.key === 'ArrowUp' && rows.length) {
			e.preventDefault();
			active = (active - 1 + rows.length) % rows.length;
		} else if (e.key === 'Enter' && open && active >= 0) {
			e.preventDefault();
			pick(active);
		}
	}

	function onFocusOut(e: FocusEvent) {
		if (!root?.contains(e.relatedTarget as Node | null)) open = false;
	}
</script>

<form
	bind:this={root}
	action="/search"
	method="GET"
	role="search"
	class="relative flex min-w-0 items-center"
	onfocusout={onFocusOut}
>
	<label for="site-search" class="sr-only">Search films, people and series</label>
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
			role="combobox"
			aria-expanded={open && rows.length > 0}
			aria-controls={listId}
			aria-autocomplete="list"
			aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
			bind:value={text}
			oninput={onInput}
			onkeydown={onKeydown}
			onfocus={() => (open = rows.length > 0)}
			placeholder="Search films, people, series"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="search"
			class="border-white/10 bg-white/5 focus:border-white/30 focus:bg-white/10 h-11 w-full rounded-full border pr-4 pl-10 text-base text-ink placeholder:text-ink-muted"
		/>
	</div>
	<button type="submit" class="sr-only">Search</button>

	{#if open && rows.length}
		<ul
			id={listId}
			role="listbox"
			aria-label="Suggestions"
			class="absolute top-full right-0 left-0 z-50 mt-1 max-h-96 overflow-auto rounded-md border border-line-strong bg-surface py-1 shadow-lift"
		>
			{#each rows as row, i (row.href + i)}
				<li
					id="{listId}-{i}"
					role="option"
					aria-selected={i === active}
					class="flex min-h-11 cursor-pointer items-baseline gap-2 px-3 py-2 aria-selected:bg-raised {row.kind ===
					'all'
						? 'border-t border-line text-accent-strong'
						: ''}"
					onmousedown={(e) => e.preventDefault()}
					onclick={() => pick(i)}
					onkeydown={() => {}}
					onmousemove={() => (active = i)}
				>
					<span class="min-w-0 flex-1 truncate">{row.label}</span>
					{#if row.kind === 'person' || row.kind === 'series'}
						<span class="rounded-sm bg-raised px-1.5 text-xs text-ink-muted uppercase">
							{row.kind === 'person' ? 'Person' : 'Series'}
						</span>
					{/if}
					{#if row.detail}<span class="shrink-0 text-xs text-ink-muted">{row.detail}</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}
	<span class="sr-only" role="status">
		{open && rows.length ? `${rows.length} suggestions available` : ''}
	</span>
</form>
