<script lang="ts">
	import { page } from '$app/state';
	import { toasts } from '../library-state.svelte';
	import Icon from '../ui/Icon.svelte';

	// Shown from halfway down any page that scrolls for more than one screen. Kept out of the tab order while hidden.
	let shown = $state(false);
	function measure() {
		const room = document.documentElement.scrollHeight - innerHeight;
		shown = room > innerHeight && scrollY >= room / 2;
	}
	// A new page can be shorter without any scroll event.
	$effect(() => {
		void page.url.pathname;
		measure();
	});
	function toTop() {
		const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
		// The button is about to hide, so focus goes to the start of the content instead of being lost.
		document.getElementById('main')?.focus({ preventScroll: true });
		scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
	}
</script>

<svelte:window onscroll={measure} onresize={measure} />

<!-- Above the phone navigation, under the header and dialogs. On a phone the Ask page keeps its message box in this corner. -->
<button
	type="button"
	onclick={toTop}
	aria-label="Back to top"
	title="Back to top"
	data-shown={shown || undefined}
	class={['top toggle size-12', { 'max-lg:hidden': page.url.pathname === '/ask' || toasts.now }]}
>
	<Icon name="arrow-up" size={20} />
</button>

<style>
	.top {
		position: fixed;
		z-index: 30;
		right: max(1rem, env(safe-area-inset-right));
		bottom: calc(var(--nav-h) + 1rem);
		background: rgb(28 28 32 / 0.86);
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.18),
			var(--shadow-lift);
		opacity: 0;
		visibility: hidden;
		translate: 0 0.5rem;
		transition:
			opacity 240ms ease-out,
			translate 240ms var(--ease-projector),
			visibility 240ms,
			background-color var(--duration-fast),
			scale var(--duration-fast);
	}
	.top[data-shown] {
		opacity: 1;
		visibility: visible;
		translate: 0;
	}
	.top:hover {
		background: rgb(58 58 64 / 0.95);
	}
	@media (min-width: 64rem) {
		.top {
			right: 1.5rem;
		}
	}
</style>
