<script lang="ts">
	import Icon from '../ui/Icon.svelte';

	// The viewer's own 1-10 rating: one pill that opens into ten stars. White stars, so it is never mistaken for the gold
	// audience score. A click or tap saves at once; with the keyboard, arrows choose and Enter (or leaving) saves.
	let {
		value,
		onchange,
		disabled = false,
		film
	}: {
		value: number | null;
		/** The new rating, or null to remove it. */
		onchange: (next: number | null) => void;
		disabled?: boolean;
		/** Names the film where several of these share a page. */
		film?: string;
	} = $props();

	const uid = $props.id();
	const STEPS = Array.from({ length: 10 }, (_, i) => i + 1);
	let open = $state(false);
	let draft = $state<number | null>(null);
	let hover = $state<number | null>(null);
	let trigger = $state<HTMLButtonElement>();
	let panel = $state<HTMLDivElement>();
	const lit = $derived(hover ?? draft ?? 0);

	function show() {
		draft = value;
		hover = null;
		open = true;
		// The chosen star, or the first one: where the arrow keys start.
		requestAnimationFrame(() =>
			(
				panel?.querySelector<HTMLInputElement>('input:checked') ?? panel?.querySelector('input')
			)?.focus()
		);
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

{#if open}
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		bind:this={panel}
		class="flex w-fit max-w-full flex-wrap items-center gap-x-1 rounded-3xl bg-ink/12 px-2 ring-1 ring-ink/14 ring-inset"
		onfocusout={(e) => {
			if (open && !panel?.contains(e.relatedTarget as Node | null)) save(draft, false);
		}}
		onkeydown={(e) => {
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
		<fieldset class="flex" onpointerleave={() => (hover = null)}>
			<legend class="sr-only">Your rating{film ? ` for ${film}` : ''}, 1 to 10</legend>
			{#each STEPS as n (n)}
				<!-- The label takes the pointer (and saves); the input inside is the keyboard and screen reader control. -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
				<label
					class="grid h-11 w-6.5 cursor-pointer place-items-center rounded-md transition-[color,transform] duration-(--duration-fast) hover:scale-115 has-focus-visible:outline-2 has-focus-visible:outline-ink {n <=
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
						onchange={() => (draft = n)}
						class="sr-only"
						aria-label="{n} out of 10"
					/>
					<Icon name="star" size={20} filled={n <= lit} />
				</label>
			{/each}
		</fieldset>
		<span class="min-w-11 text-center text-sm font-bold tabular-nums" aria-hidden="true">
			{lit ? `${lit}/10` : ''}
		</span>
		{#if value !== null}
			<button
				type="button"
				onclick={() => save(null)}
				class="min-h-11 rounded-full px-3 text-sm font-semibold text-ink-muted hover:text-ink"
			>
				Remove
			</button>
		{/if}
	</div>
{:else}
	<button
		bind:this={trigger}
		type="button"
		aria-disabled={disabled}
		aria-expanded="false"
		data-on={value !== null || undefined}
		onclick={() => !disabled && show()}
		class="toggle min-h-11 w-fit gap-2 px-4.5 text-sm font-semibold"
	>
		<Icon name="star" size={17} filled={value !== null} />
		{#if value === null}
			Rate movie
		{:else}
			<span>Your rating <span class="font-extrabold tabular-nums">{value}/10</span></span>
		{/if}
		{#if film}<span class="sr-only"> for {film}</span>{/if}
	</button>
{/if}
