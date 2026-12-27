<script lang="ts" generics="V extends string">
	import Icon from '../ui/Icon.svelte';

	// A compact pill that opens a dark panel of choices: a floating list beside the pill, a sheet from the bottom on a phone.
	// Every choice is a real link (`href`) or a button (`onselect`), so it works by Tab and by screen reader as it stands;
	// arrow keys, Home, End and typing a first letter are added on top. The popover API gives Esc, tap-outside and focus return.
	let {
		label,
		value,
		options,
		href,
		onselect,
		all
	}: {
		/** What is being chosen: "Genre". */
		label: string;
		value: V;
		options: { value: V; label: string }[];
		href?: (value: V) => string;
		onselect?: (value: V) => void;
		/** The choice that means "no filter": the pill then reads as the label alone. */
		all?: V;
	} = $props();

	const id = $props.id();
	let trigger = $state<HTMLButtonElement>();
	let panel = $state<HTMLDivElement>();
	let open = $state(false);
	let find = $state('');

	const chosen = $derived(options.find((o) => o.value === value));
	const plain = $derived(all !== undefined && value === all);
	/** Past this many, a list is searched rather than read. */
	const LONG = 24;
	const shown = $derived(
		find.trim()
			? options.filter((o) => o.label.toLowerCase().includes(find.trim().toLowerCase()))
			: options
	);
	const columns = $derived(options.length > LONG ? 3 : options.length > 10 ? 2 : 1);

	const EDGE = 12;
	const GAP = 8;
	/** From sm up the panel hangs off the pill, kept inside the window. On a phone the stylesheet makes it a sheet. */
	function place() {
		if (!trigger || !panel) return;
		panel.style.cssText = '';
		if (!matchMedia('(min-width: 40rem)').matches) return;
		const t = trigger.getBoundingClientRect();
		const below = innerHeight - t.bottom - GAP - EDGE;
		const above = t.top - GAP - EDGE;
		const up = below < Math.min(panel.offsetHeight, 280) && above > below;
		panel.style.maxHeight = `${Math.min(up ? above : below, 480)}px`;
		panel.style.left = `${Math.max(EDGE, Math.min(t.left, innerWidth - panel.offsetWidth - EDGE))}px`;
		panel.style.top = up ? `${t.top - GAP - panel.offsetHeight}px` : `${t.bottom + GAP}px`;
	}
	const items = () => [...(panel?.querySelectorAll<HTMLElement>('[data-option]') ?? [])];

	function toggled(e: ToggleEvent) {
		open = e.newState === 'open';
		if (!open) {
			find = '';
			return;
		}
		place();
		(panel?.querySelector<HTMLElement>('[aria-current]') ?? items()[0])?.focus();
	}
	function keys(e: KeyboardEvent) {
		if (e.ctrlKey || e.metaKey || e.altKey) return;
		const typing = (e.target as HTMLElement).tagName === 'INPUT';
		const list = items();
		const at = list.indexOf(document.activeElement as HTMLElement);
		const list_ = panel?.querySelector('ul');
		const row = list_ ? getComputedStyle(list_).gridTemplateColumns.split(' ').length : 1;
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
	function choose(v: V) {
		panel?.hidePopover();
		onselect?.(v);
	}
</script>

<svelte:window
	onresize={() => open && place()}
	onscrollcapture={(e: Event) => open && e.target !== panel && place()}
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
		}
	}}
	class="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full pr-3 pl-4 text-sm font-semibold whitespace-nowrap ring-1 transition-colors duration-(--duration-fast) ring-inset {open
		? 'bg-ink/20 ring-ink/30'
		: plain
			? 'bg-ink/8 ring-ink/12 hover:bg-ink/14'
			: 'bg-ink/16 ring-ink/25 hover:bg-ink/22'}"
>
	{#if plain}
		{label}
	{:else}
		<!-- "Season 1" already says what it is. -->
		{#if !chosen?.label.startsWith(label)}<span class="font-medium text-ink-muted">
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
	tabindex="-1"
>
	<div class="head">
		<p class="text-sm font-semibold sm:hidden">{label}</p>
		{#if options.length > LONG}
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
				{#snippet face()}
					<span class="w-4 shrink-0">
						{#if o.value === value}<Icon name="check" size={16} />{/if}
					</span>
					<span class="min-w-0 truncate" title={o.label}>{o.label}</span>
				{/snippet}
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
						{@render face()}
					</a>
				{:else}
					<button
						type="button"
						data-option
						aria-current={o.value === value ? 'true' : undefined}
						onclick={() => choose(o.value)}
						class="option"
					>
						{@render face()}
					</button>
				{/if}
			</li>
		{:else}
			<li class="px-3 py-2 text-sm text-ink-muted">Nothing matches “{find}”.</li>
		{/each}
	</ul>
</div>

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
		box-shadow: var(--shadow-pop);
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
	@media (width >= 40rem) {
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
			width: min(40rem, calc(100vw - 1.5rem));
		}
		.panel::backdrop {
			background: transparent;
		}
		.panel[data-columns='1'] .head,
		.panel[data-columns='2'] .head {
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
