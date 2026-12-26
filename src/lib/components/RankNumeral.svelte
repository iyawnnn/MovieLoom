<script lang="ts">
	// A place in a ranked row, drawn rather than typeset so all ten share one height and one baseline. The view box is cut to
	// the digits, and the solid fill hides the inner contours a variable font would otherwise show in an outline.
	let { n }: { n: number } = $props();
	const w = $derived(n > 9 ? 146 : 84);
</script>

<span class="sr-only">Number {n}</span>
<svg viewBox="0 0 {w} 108" class="h-full w-auto shrink-0" aria-hidden="true" focusable="false">
	<text x={w - 3} y="104" text-anchor="end">{n}</text>
</svg>

<style>
	text {
		font-family: var(--font-display);
		font-size: 139px;
		font-weight: 800;
		letter-spacing: -0.05em;
		fill: var(--color-surface);
		stroke: rgb(255 255 255 / 0.62);
		stroke-width: 4;
		stroke-linejoin: round;
		paint-order: stroke;
	}
	@media (forced-colors: active) {
		text {
			fill: CanvasText;
		}
	}
</style>
