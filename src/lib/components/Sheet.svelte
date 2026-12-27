<script lang="ts">
	import type { Snippet } from 'svelte';
	import IconButton from './IconButton.svelte';

	// A titled dialog: a sheet from the bottom on a phone, centred from md up. Native modal, so the focus trap, Escape and focus
	// return come with it; app.css locks page scroll. Pressing the dimmed page closes it.
	let {
		dlg = $bindable(),
		title,
		size = 'sm',
		children,
		footer
	}: {
		/** Bind it to open and close the sheet. */
		dlg?: HTMLDialogElement;
		title: string;
		size?: 'sm' | 'lg';
		children: Snippet;
		footer?: Snippet;
	} = $props();

	let pressedOutside = false;
	const uid = $props.id();
</script>

<dialog
	bind:this={dlg}
	aria-labelledby="{uid}-h"
	onpointerdown={(e) => (pressedOutside = e.target === dlg)}
	onclick={(e) => {
		if (pressedOutside && e.target === dlg) dlg?.close();
	}}
	class="quiet-scroll fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-xl bg-surface p-0 text-ink shadow-pop backdrop:bg-canvas/80 backdrop:backdrop-blur-md md:inset-0 md:m-auto md:h-fit md:max-h-[min(84dvh,46rem)] md:rounded-xl {size ===
	'lg'
		? 'md:w-[min(42rem,100vw-4rem)]'
		: 'md:w-[min(28rem,100vw-4rem)]'}"
>
	<header
		class="sticky top-0 z-10 flex items-center justify-between gap-4 bg-surface/90 py-3 pr-3 pl-5 backdrop-blur-xl md:pl-7"
	>
		<h2 id="{uid}-h" class="text-xl">{title}</h2>
		<IconButton icon="close" label="Close" onclick={() => dlg?.close()} />
	</header>
	<div
		class="px-5 pt-1 md:px-7 {footer ? 'pb-2' : 'pb-[max(1.75rem,env(safe-area-inset-bottom))]'}"
	>
		{@render children()}
	</div>
	{#if footer}
		<div
			class="sticky bottom-0 flex items-center gap-2 bg-surface px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-7"
		>
			{@render footer()}
		</div>
	{/if}
</dialog>
