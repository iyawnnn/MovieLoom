<script lang="ts">
	import { goto } from '$app/navigation';
	import Icon from '../ui/Icon.svelte';
	import { SuggestClient, type SuggestItem } from '../suggest-client.ts';

	let { query = '' }: { query?: string } = $props();

	// Writable derived: follows the page's query on back and forward, and is the typed text in between.
	let text = $derived(query);
	let items = $state<SuggestItem[]>([]);
	let open = $state(false);
	let loading = $state(false);
	let settled = $state(false); // the answer on screen belongs to the text typed
	let active = $state(-1);
	let broken = $state<Record<string, boolean>>({});
	const client = new SuggestClient(fetch);
	const listId = 'site-search-list';
	let root: HTMLFormElement | undefined;

	const GROUPS = [
		{ kind: 'film', label: 'Films' },
		{ kind: 'franchise', label: 'Franchises and universes' },
		{ kind: 'person', label: 'People' },
		{ kind: 'series', label: 'Series' }
	] as const;
	const KIND_LABEL = { film: 'Film', franchise: 'Collection', person: 'Person', series: 'Series' };

	// One flat list drives the keyboard; the groups only decide where headings go. The last row always offers the full results page.
	const rows = $derived.by(() => {
		const q = text.trim();
		const list: (SuggestItem & { group?: string })[] = [];
		for (const g of GROUPS) {
			const of = items.filter((i) => i.kind === g.kind);
			of.forEach((i, n) => list.push({ ...i, group: n === 0 ? g.label : undefined }));
		}
		if (q.length >= 2)
			list.push({
				kind: 'film',
				id: '__all',
				label: `Search for “${q}”`,
				detail: '',
				href: `/search?q=${encodeURIComponent(q)}`,
				group: undefined
			});
		return list;
	});
	const isAll = (i: number) => rows[i]?.id === '__all';

	async function onInput() {
		active = -1;
		const q = text.trim();
		if (q.length < 2) {
			items = [];
			open = false;
			loading = false;
			settled = false;
			client.cancel();
			return;
		}
		open = true;
		loading = true;
		settled = false;
		const got = await client.query(q);
		if (got === null) return; // a newer keystroke superseded this one
		items = got;
		loading = false;
		settled = true;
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
		} else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') && loading) {
			// The list on screen belongs to an earlier keystroke; wait for the answer (Enter still submits the typed text).
			if (e.key !== 'Enter') e.preventDefault();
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

	$effect(() => {
		if (active >= 0)
			document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
	});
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
			aria-expanded={open && text.trim().length >= 2}
			aria-controls={listId}
			aria-autocomplete="list"
			aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
			bind:value={text}
			oninput={onInput}
			onkeydown={onKeydown}
			onfocus={() => (open = text.trim().length >= 2 && (settled || loading))}
			placeholder="Search films, people, series"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			enterkeyhint="search"
			class="h-11 w-full rounded-full border border-line-strong bg-surface pr-4 pl-10 text-base text-ink placeholder:text-ink-muted focus:bg-raised"
		/>
	</div>
	<button type="submit" class="sr-only">Search</button>

	{#if open && text.trim().length >= 2}
		<ul
			id={listId}
			role="listbox"
			aria-label="Suggestions"
			class="absolute top-full right-0 left-0 z-50 mt-2 max-h-[min(30rem,70dvh)] overflow-auto rounded-xl border border-line-strong bg-surface py-1 shadow-lift lg:left-auto lg:w-[28rem]"
		>
			{#if loading}
				<li role="presentation" class="px-3 py-2 text-sm text-ink-muted">Searching…</li>
			{/if}
			{#each rows as row, i (row.kind + row.id)}
				{#if row.group}
					<li role="presentation" class="px-3 pt-3 pb-1 text-xs font-bold text-ink-muted">
						{row.group}
					</li>
				{/if}
				{#if i === rows.length - 1 && !loading && settled && rows.length === 1}
					<li role="presentation" class="px-3 py-3 text-sm text-ink-muted">
						No quick matches. Search the full catalog, or describe what you want on the Ask page.
					</li>
				{/if}
				<li
					id="{listId}-{i}"
					role="option"
					aria-selected={i === active}
					class="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 aria-selected:bg-raised aria-selected:shadow-[inset_3px_0_0_var(--color-accent)] {isAll(
						i
					)
						? 'mt-1 border-t border-line font-semibold text-accent-strong'
						: ''}"
					onmousedown={(e) => e.preventDefault()}
					onclick={() => pick(i)}
					onkeydown={() => {}}
					onmousemove={() => (active = i)}
				>
					{#if row.kind === 'film' && !isAll(i)}
						<span
							class="grid h-[3.75rem] w-10 shrink-0 place-items-center overflow-hidden rounded-sm bg-raised text-ink-muted"
						>
							{#if row.thumb && !broken[row.id]}
								<img
									src={row.thumb}
									alt=""
									width="40"
									height="60"
									loading="lazy"
									decoding="async"
									onerror={() => (broken[row.id] = true)}
									class="size-full object-cover"
								/>
							{:else}
								<Icon name="film" size={18} />
							{/if}
						</span>
					{:else if isAll(i)}
						<span class="grid size-10 shrink-0 place-items-center text-ink-muted">
							<Icon name="search" size={18} />
						</span>
					{:else}
						<span
							class="grid size-10 shrink-0 place-items-center rounded-full bg-raised text-ink-muted"
						>
							<Icon name={row.kind === 'person' ? 'user' : 'film'} size={18} />
						</span>
					{/if}
					<span class="grid min-w-0 flex-1">
						<span class="truncate {isAll(i) ? '' : 'font-semibold text-ink'}">
							{#if !isAll(i)}<span class="sr-only">{KIND_LABEL[row.kind]}: </span>{/if}{row.label}
						</span>
						{#if row.detail}
							<span class="truncate text-xs text-ink-muted">
								{row.detail}
							</span>
						{/if}
					</span>
					{#if !isAll(i) && row.kind !== 'film'}
						<span
							aria-hidden="true"
							class="shrink-0 rounded-full border border-line-strong px-2 text-xs text-ink-muted"
						>
							{KIND_LABEL[row.kind]}
						</span>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	<span class="sr-only" role="status">
		{#if loading}Searching{:else if open && settled}{items.length
				? `${items.length} suggestions available`
				: 'No quick matches'}{/if}
	</span>
</form>
