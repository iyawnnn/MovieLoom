<script lang="ts">
	// A place in a ranked row, drawn rather than typeset so all ten share one height and one baseline. The view box is cut to
	// each digit's own width, so the gap to the poster looks the same after a 1 as after an 8. The fill is solid: it hides the
	// inner contours a variable font would otherwise show in an outline.
	let { n }: { n: number } = $props();
	const uid = $props.id();
	const w = $derived(n > 9 ? 124 : n === 1 ? 50 : 73);
</script>

<span class="sr-only">Number {n}</span>
<svg
	viewBox="0 0 {w} 106"
	class="h-full w-auto shrink-0 overflow-visible"
	aria-hidden="true"
	focusable="false"
>
	<defs>
		<linearGradient id="{uid}-f" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="#34343b" />
			<stop offset="1" stop-color="#101013" />
		</linearGradient>
	</defs>
	<text x={w - 2} y="103" text-anchor="end" fill="url(#{uid}-f)">{n}</text>
</svg>

<style>
	text {
		font-family: var(--font-display);
		font-size: 139px;
		font-weight: 800;
		letter-spacing: -0.09em;
		stroke: rgb(255 255 255 / 0.5);
		stroke-width: 3;
		stroke-linejoin: round;
		paint-order: stroke;
	}
	@media (forced-colors: active) {
		text {
			fill: CanvasText;
		}
	}
</style>
