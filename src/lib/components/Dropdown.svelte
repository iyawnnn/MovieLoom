<script lang="ts" generics="V extends string">
	import { flushSync } from 'svelte';
	import type { Option } from '../types';
	import Icon from '../ui/Icon.svelte';
	import type { IconName } from '../ui/icons.ts';

	// A compact pill that opens a dark panel of choices: a floating list beside the pill, a sheet from the bottom on a phone.
	// Every choice is a real link (`href`) or a button (`onselect`), so it works by Tab and by screen reader as it stands;
	// arrow keys, Home, End and typing a first letter are added on top. The popover API gives Esc, tap-outside and focus return.
	let {
		label,
		value,
		options,
		href,
		onselect,
		all,
		icon,
		look = 'pill'
	}: {
		/** What is being chosen: "Genre". */
		label: string;
		value: V;
		options: Option<V>[];
		href?: (value: V) => string;
		onselect?: (value: V) => void;
		/** The choice that means "no filter": the pill then reads as the label alone. */
		all?: V;
		/** Drawn before the choice, which then stands without its label. */
		icon?: IconName;
		/** pill: reads as its choice. label: keeps its label, for a page that lists the choices itself. row: a line of a sheet. */
		look?: 'pill' | 'label' | 'row';
	} = $props();

	const id = $props.id();
	let trigger = $state<HTMLButtonElement>();
	let panel = $state<HTMLDivElement>();
	let open = $state(false);
	let find = $state('');

	const has = (o: Option<V>, v: V) => o.value === v || !!o.sub?.some((s) => s.value === v);
	const chosen = $derived(
		options.find((o) => o.value === value) ??
			options.flatMap((o) => o.sub ?? []).find((o) => o.value === value)
	);
	/** The group that is open: beside the list, or under its row on a phone. */
	let group = $state<V>();
	const grouped = $derived(options.some((o) => o.sub));
	const plain = $derived(all !== undefined && value === all);
	/** Past this many, a list is searched rather than read. */
	const LONG = 24;
	const long = $derived(options.length > LONG);
	const shown = $derived(
		find.trim()
			? options.filter((o) => o.label.toLowerCase().includes(find.trim().toLowerCase()))
			: options
	);
	const columns = $derived(options.length > 16 ? 3 : options.length > 8 ? 2 : 1);

	const wide = () => matchMedia('(min-width: 40rem)').matches;
	const EDGE = 12;
	const GAP = 8;
	/**
	 * From sm up the panel hangs off the pill: from its left edge, or from its right where the window ends first, and above it
	 * where there is no room below. On a phone the stylesheet makes it a sheet.
	 */
	function place() {
		if (!trigger || !panel) return;
		panel.style.cssText = '';
		if (!wide()) return;
		const t = trigger.getBoundingClientRect();
		const below = innerHeight - t.bottom - GAP - EDGE;
		const above = t.top - GAP - EDGE;
		const up = below < Math.min(panel.offsetHeight, 280) && above > below;
		panel.style.maxHeight = `${Math.min(up ? above : below, 480)}px`;
		// Kept inside the page's own margin, so the panel lines up with what is around it.
		const page = trigger.closest('.page-x');
		const side = (page && parseFloat(getComputedStyle(page).paddingRight)) || EDGE;
		const room = document.documentElement.clientWidth - side - panel.offsetWidth;
		panel.style.left = `${Math.max(EDGE, Math.min(t.left <= room ? t.left : t.right - panel.offsetWidth, room))}px`;
		panel.style.top = up ? `${t.top - GAP - panel.offsetHeight}px` : `${t.bottom + GAP}px`;
	}
	const items = () => [...(panel?.querySelectorAll<HTMLElement>('[data-option]') ?? [])];

	function toggled(e: ToggleEvent) {
		if (e.newState === 'open') return enter();
		open = false;
		find = '';
	}
	/** The toggle event comes a moment after the panel; opened by key, this runs at once so the next key is not lost. */
	function enter() {
		if (open) return;
		open = true;
		group = (
			options.find((o) => o.sub && has(o, value)) ??
			(wide() ? options.find((o) => o.sub) : undefined)
		)?.value;
		flushSync();
		place();
		(panel?.querySelector<HTMLElement>('[aria-current]') ?? items()[0])?.focus();
	}
	function keys(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		const typing = (e.target as HTMLElement).tagName === 'INPUT';
		const now = document.activeElement as HTMLElement;
		const ul = now.closest('ul') ?? panel?.querySelector('ul');
		const list = items().filter((el) => el.closest('ul') === ul);
		const at = list.indexOf(now);
		const row = ul ? getComputedStyle(ul).gridTemplateColumns.split(' ').length : 1;
		// Right goes into a group, Left comes back out of it.
		const inner = now.closest('li')?.querySelector<HTMLElement>(':scope ul [data-option]');
		const outer = ul?.parentElement?.closest('li')?.querySelector<HTMLElement>('[data-option]');
		if ((e.key === 'ArrowRight' && inner) || (e.key === 'ArrowLeft' && outer && at % row === 0)) {
			e.preventDefault();
			(e.key === 'ArrowRight' ? inner : outer)?.focus();
			return;
		}
		const to: Record<string, number> = {
			ArrowDown: at < 0 ? 0 : at + row,
			ArrowUp: at - row
		};
		if (!typing)
			Object.assign(to, { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: list.length - 1 });
		let next = to[e.key];
		if (next === undefined && !typing && e.key.length === 1 && /\S/.test(e.key)) {
			const starts = (el: HTMLElement) =>
				el.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase());
			next = list.findIndex((el, i) => i > at && starts(el));
			if (next < 0) next = list.findIndex(starts);
			if (next < 0) return;
		}
		if (next === undefined) return;
		e.preventDefault();
		list[Math.max(0, Math.min(next, list.length - 1))]?.focus();
	}
	/** On a phone a second tap folds the group again; beside the list one is always open. */
	function show(v: V) {
		group = group === v && !wide() ? undefined : v;
	}
	// The browser closes the sheet on a press outside it, then lets the same press land on whatever is beneath.
	let outside = false;
	function pressed(e: PointerEvent) {
		const t = e.target as Node;
		outside = open && !wide() && !panel?.contains(t) && !trigger?.contains(t);
	}
	function swallow(e: MouseEvent) {
		if (!outside) return;
		outside = false;
		e.preventDefault();
		e.stopPropagation();
	}
	function choose(v: V) {
		panel?.hidePopover();
		onselect?.(v);
	}
</script>

<svelte:window
	onresize={() => open && place()}
	onscrollcapture={(e: Event) => open && e.target !== panel && place()}
	onpointerdowncapture={pressed}
	onclickcapture={swallow}
/>

<button
	bind:this={trigger}
	type="button"
	popovertarget="{id}-panel"
	aria-expanded={open}
	onkeydown={(e) => {
		if (e.key === 'ArrowDown' && !open) {
			e.preventDefault();
			panel?.showPopover();
			enter();
		}
	}}
	class="min-h-11 max-w-full min-w-0 items-center gap-2 text-sm font-semibold whitespace-nowrap transition-colors duration-(--duration-fast) {look ===
	'row'
		? 'flex w-full rounded-md px-3 hover:bg-ink/8'
		: `inline-flex rounded-full pr-3 ring-1 ring-inset ${icon ? 'pl-3' : 'pl-4'}`} {look === 'row'
		? ''
		: open
			? 'bg-ink/20 ring-ink/30'
			: plain
				? 'bg-ink/8 ring-ink/12 hover:bg-ink/14'
				: all === undefined
					? 'bg-ink/8 ring-ink/12 hover:bg-ink/14'
					: 'bg-ink/20 ring-ink/45 hover:bg-ink/26'}"
>
	{#if look === 'row'}
		{label}
		<span class="ml-auto min-w-0 truncate {plain ? 'font-medium text-ink-muted' : 'text-ink'}">
			{chosen?.label ?? value}
		</span>
	{:else if plain || look === 'label'}
		{label}
		{#if !plain}<span class="sr-only">{chosen?.label ?? value}</span>{/if}
	{:else}
		{#if icon}<Icon name={icon} size={18} />{/if}
		<!-- A filter in use reads as its choice alone; "Season 1" already says what it is. -->
		{#if !chosen?.label.startsWith(label)}<span
				class={all === undefined && !icon
					? 'font-medium text-ink-muted max-[23rem]:sr-only'
					: 'sr-only'}
			>
				{label}
			</span>{/if}
		<span class="truncate">{chosen?.label ?? value}</span>
	{/if}
	<span
		class="shrink-0 text-ink-muted transition-transform duration-(--duration-base) {open
			? '-rotate-90'
			: 'rotate-90'}"
	>
		<Icon name="chevron-right" size={14} />
	</span>
</button>

<!-- The keys are shortcuts between the links and buttons inside, which work without them. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
	bind:this={panel}
	id="{id}-panel"
	popover="auto"
	role="group"
	aria-label={label}
	ontoggle={toggled}
	onkeydown={keys}
	class="panel quiet-scroll"
	data-columns={columns}
	data-long={long || undefined}
	data-grouped={grouped || undefined}
	tabindex="-1"
>
	<div class="head">
		<p class="text-sm font-semibold sm:hidden">{label}</p>
		{#if long}
			<input
				type="search"
				bind:value={find}
				placeholder="Find in {options.length} choices"
				aria-label="Find a {label.toLowerCase()}"
				class="min-h-11 w-full rounded-full bg-ink/8 px-4 text-base ring-1 ring-ink/12 ring-inset placeholder:text-ink-muted sm:text-sm"
			/>
		{/if}
	</div>
	<ul>
		{#each shown as o (o.value)}
			<li>
				{#if o.sub}
					<button
						type="button"
						data-option
						aria-expanded={group === o.value}
						onclick={() => show(o.value)}
						onfocus={() => wide() && show(o.value)}
						class="option"
					>
						{@render face(o, has(o, value))}
						<span class="turn ml-auto text-ink-muted"><Icon name="chevron-right" size={14} /></span>
					</button>
					{#if group === o.value}
						<ul class="sub" aria-label={o.label}>
							{#each o.sub as s, i (s.value)}
								<li class={i ? '' : 'col-span-full'}>{@render choice(s)}</li>
							{/each}
						</ul>
					{/if}
				{:else}
					{@render choice(o)}
				{/if}
			</li>
		{:else}
			<li class="px-3 py-2 text-sm text-ink-muted">Nothing matches “{find}”.</li>
		{/each}
	</ul>
</div>

{#snippet face(o: Option, on: boolean)}
	<span class="w-4 shrink-0">
		{#if on}<Icon name="check" size={16} />{/if}
	</span>
	<span class="min-w-0 truncate" title={o.label}>{o.label}</span>
{/snippet}

{#snippet choice(o: Option<V>)}
	{#if href}
		<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured -->
		<a
			data-option
			href={href(o.value)}
			aria-current={o.value === value ? 'true' : undefined}
			data-sveltekit-reset="false"
			data-sveltekit-keepfocus
			onclick={() => choose(o.value)}
			class="option"
		>
			{@render face(o, o.value === value)}
		</a>
	{:else}
		<button
			type="button"
			data-option
			aria-current={o.value === value ? 'true' : undefined}
			onclick={() => choose(o.value)}
			class="option"
		>
			{@render face(o, o.value === value)}
		</button>
	{/if}
{/snippet}

<style>
	.panel {
		position: fixed;
		inset: auto 0 0;
		width: auto;
		max-width: none;
		max-height: min(70dvh, 34rem);
		margin: 0;
		padding: 0.5rem 0.75rem calc(1rem + env(safe-area-inset-bottom));
		overflow-y: auto;
		overscroll-behavior: contain;
		border: 0;
		border-radius: var(--radius-xl) var(--radius-xl) 0 0;
		background: var(--color-raised);
		color: var(--color-ink);
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.1),
			var(--shadow-pop);
	}
	.panel::backdrop {
		background: rgb(0 0 0 / 0.55);
	}
	.head {
		position: sticky;
		top: -0.5rem;
		z-index: 1;
		display: grid;
		gap: 0.5rem;
		margin-inline: -0.75rem;
		padding: 0.75rem;
		background: var(--color-raised);
	}
	ul {
		display: grid;
		gap: 0.125rem;
	}
	.panel[data-columns='3'] ul {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.option {
		display: flex;
		width: 100%;
		min-height: 2.75rem;
		align-items: center;
		gap: 0.5rem;
		padding-inline: 0.625rem 0.875rem;
		border-radius: var(--radius-md);
		color: var(--color-ink-soft);
		font-size: var(--text-sm);
		font-weight: 500;
		text-align: left;
		text-decoration: none;
	}
	.option:hover {
		background: rgb(255 255 255 / 0.08);
		color: var(--color-ink);
	}
	.option:focus-visible {
		outline-offset: -2px;
		box-shadow: none;
	}
	.option[aria-current] {
		background: rgb(255 255 255 / 0.12);
		color: var(--color-ink);
		font-weight: 700;
	}
	/* A group opens under its row on a phone, and beside the list where there is room for two columns. */
	.option[aria-expanded='true'] {
		color: var(--color-ink);
	}
	.option[aria-expanded='true'] .turn {
		rotate: 90deg;
	}
	.panel .sub {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		padding: 0.125rem 0 0.5rem 1.625rem;
	}
	@media (width >= 40rem) {
		.panel[data-grouped] {
			width: 27rem;
		}
		.panel[data-grouped] > ul {
			position: relative;
			width: 10rem;
		}
		.panel .sub {
			position: absolute;
			top: 0;
			bottom: 0;
			align-content: start;
			left: 100%;
			width: 15.5rem;
			margin-left: 0.5rem;
			padding: 0 0 0 0.5rem;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			border-left: 1px solid var(--color-line);
		}
		.option[aria-expanded='true'] {
			background: rgb(255 255 255 / 0.08);
		}
		.option[aria-expanded='true'] .turn {
			rotate: none;
		}
		.panel {
			inset: auto;
			min-width: 13rem;
			padding: 0.5rem;
			border-radius: var(--radius-lg);
		}
		.panel[data-columns='2'] {
			width: 25rem;
		}
		.panel[data-columns='3'] {
			width: min(38rem, calc(100vw - 2.5rem));
		}
		.panel::backdrop {
			background: transparent;
		}
		.panel:not([data-long]) .head {
			display: none;
		}
		.head {
			margin-inline: -0.5rem;
			padding: 0.5rem;
		}
		.panel[data-columns='2'] ul {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.panel[data-columns='3'] ul {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.option {
			min-height: 2.5rem;
		}
	}
	@media (prefers-reduced-motion: no-preference) {
		.panel:popover-open {
			animation: appear var(--duration-base) var(--ease-projector);
		}
	}
	@keyframes appear {
		from {
			opacity: 0;
			translate: 0 0.5rem;
		}
	}
	@media (forced-colors: active) {
		.panel {
			border: 1px solid CanvasText;
		}
	}
</style>
