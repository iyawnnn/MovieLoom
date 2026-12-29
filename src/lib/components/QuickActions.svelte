<script lang="ts">
	import { isSaving, loadStates, more, quickActions } from '../library-state.svelte';
	import type { FilmSummary } from '../types';
	import Icon from '../ui/Icon.svelte';

	// Watchlist, Watched and Favorite on a card. The card is a link, so these sit beside it in the markup and over it on
	// screen. With a mouse they appear on hover or focus; on touch or a narrow screen one button opens them as a sheet.
	let {
		film,
		inline = false
	}: {
		film: Pick<FilmSummary, 'id' | 'title'>;
		/** In a row of buttons rather than over a picture: always shown. */
		inline?: boolean;
	} = $props();

	const actions = $derived(quickActions(film));
	const busy = $derived(isSaving(film.id));
	// The state is read when a card is first reached. If that fails, pressing a button says why.
	const ready = () => void loadStates().catch(() => undefined);
	const look = $derived(inline ? 'toggle size-11' : 'toggle dark size-11');
</script>

<div
	role="group"
	aria-label="Actions for {film.title}"
	class={inline ? 'flex gap-2' : 'quick absolute right-1.5 bottom-1.5 flex gap-1'}
	onpointerenter={ready}
	onfocusin={ready}
>
	{#each actions as a (a.label)}
		<button
			type="button"
			class="{look} direct"
			aria-pressed={a.on}
			aria-label="{a.label}: {film.title}"
			title={a.title}
			aria-disabled={busy}
			onclick={a.fire}
		>
			<Icon name={a.icon} size={18} filled={a.on} />
		</button>
	{/each}
	<button
		type="button"
		class="{look} menu"
		aria-haspopup="dialog"
		aria-label="Actions: {film.title}"
		title="Actions"
		onclick={() => {
			ready();
			more.film = film;
		}}
	>
		<Icon name="more" size={18} filled />
	</button>
</div>

<style>
	/* Over artwork of any colour: dark, so the icon always reads. No blur: there can be a hundred of these on a page. */
	.dark {
		backdrop-filter: none;
	}
	.dark:not([aria-pressed='true']) {
		background: rgb(9 9 11 / 0.72);
	}
	.dark:not([aria-pressed='true']):hover {
		background: rgb(40 40 46 / 0.92);
	}
	/* The layer that places them over the picture lets presses through. */
	.quick {
		pointer-events: auto;
	}
	@media (hover: hover) {
		/* Not pressable while unseen: a tap on a touch laptop must open the title. */
		.quick {
			opacity: 0;
			pointer-events: none;
			transition: opacity var(--duration-fast);
		}
		:global(.quick-host:is(:hover, :focus-within)) .quick {
			opacity: 1;
			pointer-events: auto;
		}
	}
	/* On a small card the disc is drawn smaller than the 44px that takes the touch. */
	@media (hover: none) {
		.quick {
			right: 0;
			bottom: 0;
		}
		.dark {
			padding: 0.375rem;
			background-clip: content-box !important;
			box-shadow: none;
		}
	}
	.menu {
		display: none;
	}
	@media (hover: none), (width < 40rem) {
		.direct {
			display: none;
		}
		.menu {
			display: inline-flex;
		}
	}
</style>
