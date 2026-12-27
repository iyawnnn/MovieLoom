<script lang="ts">
	import { fly } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import Icon from '../ui/Icon.svelte';

	// The viewer's own 1-10 rating: one pill that opens ten stars in a popover over the page, so nothing around it moves.
	// White stars, so it is never mistaken for the gold audience score. A click or tap saves at once; with the keyboard,
	// arrows choose and Enter (or leaving) saves.
	let {
		value,
		onchange,
		disabled = false,
		compact = false,
		film
	}: {
		value: number | null;
		/** The new rating, or null to remove it. */
		onchange: (next: number | null) => void;
		disabled?: boolean;
		/** A small dark pill for the corner of artwork. The button around it keeps the full touch size. */
		compact?: boolean;
		/** Names the film where several of these share a page. */
		film?: string;
	} = $props();

	const uid = $props.id();
	const STEPS = Array.from({ length: 10 }, (_, i) => i + 1);
	let open = $state(false);
	let draft = $state<number | null>(null);
	let hover = $state<number | null>(null);
	let root = $state<HTMLDivElement>();
	let trigger = $state<HTMLButtonElement>();
	let panel = $state<HTMLDivElement>();
	let spot = $state({ left: 0, width: 0, up: false });
	const lit = $derived(hover ?? draft ?? 0);
	const motion = $derived({
		y: spot.up ? 6 : -6,
		duration: prefersReducedMotion.current ? 0 : 140
	});

	const EDGE = 16;
	const HEIGHT = 170; // the popover with its Remove row
	const BAR = 64; // the header, and the phone navigation
	/** Under the button, or above it where there is no room below; never past the sides of the screen. */
	function place() {
		const t = trigger!.getBoundingClientRect();
		const screen = document.body.clientWidth; // without the space kept for the scrollbar
		const width = Math.min(320, screen - 2 * EDGE);
		const left = Math.max(EDGE, Math.min(t.left, screen - EDGE - width)) - t.left;
		const below = innerHeight - t.bottom - (screen < 1024 ? BAR : 0);
		spot = { left, width, up: below < HEIGHT && t.top - BAR > HEIGHT };
	}

	function show() {
		draft = value;
		hover = null;
		place();
		open = true;
		// The chosen star, or the first one: where the arrow keys start.
		requestAnimationFrame(() => {
			(
				panel?.querySelector<HTMLInputElement>('input:checked') ?? panel?.querySelector('input')
			)?.focus({ preventScroll: true });
			panel?.scrollIntoView({ block: 'nearest' }); // only moves on a screen too short for either side
		});
	}
	function close(focus = true) {
		open = false;
		if (focus) requestAnimationFrame(() => trigger?.focus());
	}
	function save(next: number | null, focus = true) {
		if (next !== value) onchange(next);
		close(focus);
	}
</script>

<svelte:window
	onresize={() => open && place()}
	onpointerdown={(e: PointerEvent) => {
		if (open && !root?.contains(e.target as Node)) save(draft, false);
	}}
/>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	bind:this={root}
	class="relative w-fit"
	onfocusout={(e) => {
		if (open && !root?.contains(e.relatedTarget as Node | null)) save(draft, false);
	}}
	onkeydown={(e) => {
		if (!open) return;
		if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
			e.preventDefault();
			save(draft);
		}
		// Escape closes the stars, not the dialog they may sit in.
		if (e.key !== 'Escape') return;
		e.preventDefault();
		e.stopPropagation();
		close();
	}}
>
	<!-- mousedown would move focus out of the open popover and close it, and the click would open it again. -->
	<button
		bind:this={trigger}
		type="button"
		aria-disabled={disabled}
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-controls={open ? `${uid}-p` : undefined}
		onmousedown={(e) => open && e.preventDefault()}
		onclick={() => (open ? save(draft) : !disabled && show())}
		class={compact
			? 'group/rate grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-full p-2'
			: 'toggle min-h-11 gap-2 px-4.5 text-sm font-semibold'}
	>
		<span
			class={compact
				? 'inline-flex h-7 items-center gap-1 rounded-full bg-canvas/75 px-2.5 text-xs font-bold text-ink ring-1 ring-ink/20 backdrop-blur-sm transition-colors duration-(--duration-fast) group-hover/rate:bg-canvas/90'
				: 'contents'}
		>
			<Icon name="star" size={compact ? 13 : 17} filled={value !== null} />
			{#if value === null}
				Rate movie
			{:else}
				<span>
					<span class="sr-only">Your rating </span><span class="tabular-nums">{value}/10</span>
				</span>
			{/if}
			{#if film}<span class="sr-only"> for {film}</span>{/if}
		</span>
	</button>
	{#if open}
		<!-- tabindex: a press on the popover itself, or on Remove in Safari, keeps focus inside. -->
		<div
			bind:this={panel}
			id="{uid}-p"
			role="dialog"
			aria-label="Your rating{film ? ` for ${film}` : ''}"
			tabindex="-1"
			transition:fly={motion}
			style:left="{spot.left}px"
			style:width="{spot.width}px"
			class="absolute z-30 scroll-my-20 rounded-lg border border-ink/12 bg-raised p-2 shadow-pop outline-none focus-visible:shadow-pop {spot.up
				? 'bottom-full mb-2'
				: 'top-full mt-2'}"
		>
			<div class="flex items-baseline justify-between px-1.5 pt-1 text-sm" aria-hidden="true">
				<span class="text-ink-muted">Your rating</span>
				<span class="font-bold tabular-nums">{lit ? `${lit}/10` : ''}</span>
			</div>
			<fieldset class="flex touch-manipulation" onpointerleave={() => (hover = null)}>
				<legend class="sr-only">1 to 10 stars</legend>
				{#each STEPS as n (n)}
					<!-- The label takes the pointer (and saves); the input inside is the keyboard and screen reader control. -->
					<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
					<label
						class="relative grid h-11 min-w-0 flex-1 cursor-pointer place-items-center rounded-md transition-[color,scale] duration-(--duration-fast) hover:scale-115 has-focus-visible:outline-2 has-focus-visible:outline-ink {n <=
						lit
							? 'text-ink'
							: 'text-ink/40'}"
						onpointerenter={() => (hover = n)}
						onpointerdown={(e) => e.preventDefault()}
						onclick={(e) => {
							if (e.target instanceof HTMLInputElement) return;
							e.preventDefault();
							save(n);
						}}
					>
						<input
							type="radio"
							name="{uid}-r"
							value={n}
							checked={draft === n}
							onchange={() => {
								draft = n;
								hover = null;
							}}
							class="sr-only"
							aria-label="{n} out of 10"
						/>
						<Icon name="star" size={22} filled={n <= lit} />
					</label>
				{/each}
			</fieldset>
			{#if value !== null}
				<button
					type="button"
					onclick={() => save(null)}
					class="mt-1 min-h-11 w-full rounded-md text-sm font-semibold text-ink-muted hover:bg-ink/8 hover:text-ink"
				>
					Remove rating
				</button>
			{/if}
		</div>
	{/if}
</div>
