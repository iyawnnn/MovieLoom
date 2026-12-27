<script lang="ts">
	import { tick } from 'svelte';
	import { centerCurrent } from '../center-current';
	import { fitPills } from '../fit-pills';
	import Icon from '../ui/Icon.svelte';

	// The parts of a collection (phases, eras, continuities) as one row of pills. On a phone the row
	// swipes sideways; on wider screens what does not fit goes into a More menu: the row is measured, so it adapts to any names
	// and any number of them. Each part is a link.
	interface Part {
		key: string;
		name: string;
		href: string;
		years: string;
		/** The viewer's progress; null when signed out or nothing in it can be watched. */
		progress: { watched: number; total: number } | null;
	}
	let { label, parts, current }: { label: string; parts: Part[]; current: string } = $props();

	const GAP = 8;
	const menuId = $props.id();
	let row = $state<HTMLElement>();
	let ruler = $state<HTMLElement>();
	let trigger = $state<HTMLButtonElement>();
	let open = $state(false);
	/** Indexes in the row; null on a phone, until measured and without JavaScript: every pill is there and the row swipes. */
	let fits = $state<number[] | null>(null);

	const at = $derived(parts.findIndex((p) => p.key === current));
	const shown = $derived(fits ? parts.filter((_, i) => fits!.includes(i)) : parts);
	const rest = $derived(fits ? parts.filter((_, i) => !fits!.includes(i)) : []);

	// The ruler is an unseen copy of the whole row and the More button, so a pill in the menu still has a width.
	$effect(() => {
		if (!row || !ruler) return;
		const [box, copy, selected] = [row, ruler, at];
		const phone = matchMedia('(width < 40rem)');
		const measure = () => {
			if (phone.matches) {
				fits = null;
				return;
			}
			const widths = [...copy.children].map((c) => c.getBoundingClientRect().width);
			const more = widths.pop() ?? 0;
			fits = fitPills(widths, selected, box.clientWidth, more, GAP);
		};
		measure();
		// The row changes with the window; the copies change with their text and when the font arrives.
		const ro = new ResizeObserver(measure);
		ro.observe(box);
		for (const c of copy.children) ro.observe(c);
		return () => ro.disconnect();
	});

	const items = (menu: boolean) => [
		...(row?.querySelectorAll<HTMLElement>(menu ? '[data-menu-item]' : '[data-pill]') ?? [])
	];
	async function show(last = false) {
		open = true;
		await tick();
		items(true)
			.at(last ? -1 : 0)
			?.focus();
	}
	// Tab reaches everything; the arrows are a shortcut: sideways along the row, up and down in the menu.
	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) {
			e.preventDefault();
			open = false;
			trigger?.focus();
			return;
		}
		const inMenu = (e.target as HTMLElement).matches('[data-menu-item]');
		if (e.target === trigger && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
			e.preventDefault();
			void show(e.key === 'ArrowUp');
			return;
		}
		const step = {
			[inMenu ? 'ArrowDown' : 'ArrowRight']: 1,
			[inMenu ? 'ArrowUp' : 'ArrowLeft']: -1
		}[e.key];
		if (!step && e.key !== 'Home' && e.key !== 'End') return;
		e.preventDefault();
		const list = items(inMenu);
		const i = list.indexOf(e.target as HTMLElement);
		const to = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : i + (step ?? 0);
		list[(to + list.length) % list.length]?.focus();
	}

	// A part picked in the menu moves into the row: focus goes with it.
	let picked: string | null = null;
	$effect(() => {
		// `current` first: the effect has to follow it even while nothing is picked.
		if (current !== picked) return;
		picked = null;
		void tick().then(() => row?.querySelector<HTMLElement>('[aria-current]')?.focus());
	});
	function pick(e: MouseEvent, key: string) {
		if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
		open = false;
		picked = key;
	}

	const pill =
		'inline-flex min-h-11 items-center gap-2 rounded-full max-sm:max-w-full px-3.5 text-sm font-semibold whitespace-nowrap no-underline transition-colors sm:px-4 duration-(--duration-fast)';
	const look = (on: boolean) =>
		on
			? 'bg-accent-deep text-accent-ink min-w-0'
			: 'shrink-0 bg-ink/7 text-ink-soft ring-1 ring-ink/10 ring-inset hover:bg-ink/14 hover:text-ink';
	const finished = (p: Part) => p.progress !== null && p.progress.watched === p.progress.total;
</script>

<svelte:window
	onclick={(e: MouseEvent) => {
		if (open && row && !row.contains(e.target as Node)) open = false;
	}}
/>

{#snippet face(p: Part, on: boolean)}
	<span class="truncate">{p.name}</span>
	{#if on}
		<span class="hidden text-xs font-medium tabular-nums sm:inline">{p.years}</span>
	{:else}
		<span class="sr-only">{p.years}</span>
	{/if}
	{#if finished(p)}
		<Icon name="check" size={14} filled /><span class="sr-only">All watched</span>
	{:else if p.progress?.watched}
		<span class="text-xs font-medium tabular-nums {on ? '' : 'text-ink-muted'}">
			{p.progress.watched}/{p.progress.total}<span class="sr-only"> watched</span>
		</span>
	{/if}
{/snippet}
{#snippet moreFace()}
	More <span class="rotate-90"><Icon name="chevron-right" size={14} /></span>
{/snippet}

<!-- eslint-disable svelte/no-navigation-without-resolve -- links are same-page query changes made by the page -->
<!-- The keydown handler only adds arrow-key shortcuts; every item is also reachable with Tab. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<nav
	bind:this={row}
	aria-label={label}
	class="relative {fits
		? 'flex min-w-0 gap-2'
		: 'chip-row hide-scrollbar sm:flex-nowrap sm:overflow-x-auto'}"
	{@attach centerCurrent(current)}
	{onkeydown}
	onfocusout={(e) => {
		if (open && !row?.contains(e.relatedTarget as Node | null)) open = false;
	}}
>
	{#each shown as p (p.key)}
		{const on = $derived(p.key === current)}
		<a
			data-pill
			href={p.href}
			aria-current={on ? 'true' : undefined}
			data-sveltekit-reset="false"
			data-sveltekit-replacestate
			data-sveltekit-keepfocus
			class="{pill} {look(on)}"
		>
			{@render face(p, on)}
		</a>
	{/each}
	{#if rest.length}
		<button
			bind:this={trigger}
			data-pill
			type="button"
			aria-expanded={open}
			aria-controls={open ? menuId : undefined}
			onclick={() => (open ? (open = false) : void show())}
			class="{pill} {look(false)}"
		>
			{@render moreFace()}
		</button>
		{#if open}
			<div
				id={menuId}
				class="quiet-scroll absolute top-full right-0 z-30 mt-2 grid max-h-[min(60dvh,24rem)] w-80 max-w-full gap-0.5 overflow-y-auto overscroll-contain rounded-lg bg-raised p-1.5 shadow-pop"
			>
				{#each rest as p (p.key)}
					<a
						data-menu-item
						href={p.href}
						onclick={(e) => pick(e, p.key)}
						data-sveltekit-reset="false"
						data-sveltekit-replacestate
						data-sveltekit-keepfocus
						class="flex min-h-11 items-center justify-between gap-4 rounded-md px-3 py-2 text-sm font-semibold no-underline hover:bg-ink/10 focus-visible:-outline-offset-2"
					>
						<span>{p.name}</span>
						<span class="flex shrink-0 gap-3 text-xs font-medium text-ink-muted tabular-nums">
							{#if p.progress?.watched}<span>
									{p.progress.watched}/{p.progress.total}<span class="sr-only"> watched</span>
								</span>{/if}
							<span>{p.years}</span>
						</span>
					</a>
				{/each}
			</div>
		{/if}
	{/if}

	<div inert aria-hidden="true" class="invisible absolute inset-x-0 top-0 h-0 overflow-hidden">
		<div bind:this={ruler} class="flex w-max">
			{#each parts as p (p.key)}
				<span class="{pill} {look(p.key === current)}">{@render face(p, p.key === current)}</span>
			{/each}
			<span class="{pill} {look(false)}">{@render moreFace()}</span>
		</div>
	</div>
</nav>
