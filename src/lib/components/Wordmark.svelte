<script lang="ts">
	// The name as a title card: wide capitals between two M's, with the two o's of Loom as the logo's red reels. The E and L are
	// cut at the angle of its lens. Upright strokes are heavier than level ones and round letters stand a little taller, so they
	// look even. Vector outlines, sharp at any size; the caller sets the height and the colour of the letters.
	let { class: extra = '' }: { class?: string } = $props();
</script>

<svg viewBox="0 -1 516.5 62" role="img" aria-label="MovieLoom" class="w-auto {extra}">
	<path
		fill="currentColor"
		d="M0 60L0 0L18 0L34 35L50 0L68 0L68 60L54.5 60L54.5 24L39.5 56L28.5 56L13.5 24L13.5 60ZM75 30a32 31 0 1 1 64 0a32 31 0 1 1 -64 0ZM88.5 30a18.5 20.5 0 1 0 37 0a18.5 20.5 0 1 0 -37 0ZM140 0L155 0L171 41L187 0L202 0L178 60L164 60ZM207 0L220.5 0L220.5 60L207 60ZM233.5 0L278 0L274 10.5L247 10.5L247 24.5L271.5 24.5L271.5 34.5L247 34.5L247 49.5L274.5 49.5L278.5 60L233.5 60ZM288 0L301.5 0L301.5 49.5L324 49.5L328 60L288 60ZM448.5 60L448.5 0L466.5 0L482.5 35L498.5 0L516.5 0L516.5 60L503 60L503 24L488 56L477 56L462 24L462 60Z"
	/>
	<g fill="none" stroke="var(--color-accent)" stroke-width="18.5">
		<circle cx="364" cy="30" r="21.75" />
		<circle cx="410" cy="30" r="21.75" />
	</g>
</svg>
