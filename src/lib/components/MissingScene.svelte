<!--
	A projector throwing "404" on a cinema screen, for the page of a missing address. Drawn here so it takes the page's own
	colours and typeface. Decoration: the heading beside it says the same in words.
-->
<svg viewBox="0 0 640 330" aria-hidden="true" class="block h-auto w-full">
	<defs>
		<linearGradient id="nf-beam" x1="190" y1="0" x2="330" y2="0" gradientUnits="userSpaceOnUse">
			<stop offset="0" stop-color="#fff" stop-opacity="0.5" />
			<stop offset="1" stop-color="#fff" stop-opacity="0.1" />
		</linearGradient>
		<radialGradient id="nf-glow" cx="0.5" cy="0.5" r="0.5">
			<stop offset="0" stop-color="#fff" stop-opacity="0.16" />
			<stop offset="1" stop-color="#fff" stop-opacity="0" />
		</radialGradient>
		<linearGradient id="nf-curtain" x1="0" y1="0" x2="1" y2="0" spreadMethod="repeat">
			<stop offset="0" stop-color="var(--color-accent-deep)" />
			<stop offset="1" stop-color="#5d0208" />
		</linearGradient>
	</defs>

	<ellipse cx="462" cy="132" rx="178" ry="130" fill="url(#nf-glow)" />

	<!-- Screen, with a curtain gathered at each side. -->
	<rect x="318" y="38" width="288" height="180" rx="6" fill="var(--color-raised)" />
	<rect x="326" y="46" width="272" height="164" rx="3" fill="var(--color-ink-soft)" />
	<text
		x="462"
		y="160"
		text-anchor="middle"
		font-size="92"
		font-weight="800"
		letter-spacing="-3"
		fill="var(--color-canvas)"
	>
		404
	</text>
	<g stroke="var(--color-canvas)" stroke-linecap="round" stroke-opacity="0.28">
		<path d="M352 60v26M572 150v42M545 58v14" />
		<path d="M368 194h34M520 194h14" stroke-width="2" />
	</g>
	<path d="M290 30h13c-2 70 3 130 1 194h-14c0-64 -3-124 0-194Z" fill="#7d020a" />
	<path d="M303 30h13c-2 70 3 130 1 194h-14c0-64 -3-124 0-194Z" fill="var(--color-accent-deep)" />
	<path d="M316 30h13c-2 70 3 130 1 194h-14c0-64 -3-124 0-194Z" fill="#a0020d" />
	<path d="M634 30h-13c2 70 -3 130 -1 194h14c0-64 3-124 0-194Z" fill="#7d020a" />
	<path d="M621 30h-13c2 70 -3 130 -1 194h14c0-64 3-124 0-194Z" fill="var(--color-accent-deep)" />
	<path d="M608 30h-13c2 70 -3 130 -1 194h14c0-64 3-124 0-194Z" fill="#a0020d" />
	<rect x="288" y="24" width="348" height="12" rx="6" fill="var(--color-line-strong)" />
	<!-- Over the curtain, onto the screen. -->
	<path d="M182 158 340 52v152L182 170Z" fill="url(#nf-beam)" />

	<!-- The front rows, from behind. -->
	<g fill="var(--color-raised)">
		<path d="M262 330v-34a12 12 0 0 1 12-12h26a12 12 0 0 1 12 12v34Z" /><path
			d="M322 330v-34a12 12 0 0 1 12-12h26a12 12 0 0 1 12 12v34Z"
		/><path d="M382 330v-34a12 12 0 0 1 12-12h26a12 12 0 0 1 12 12v34Z" /><path
			d="M442 330v-34a12 12 0 0 1 12-12h26a12 12 0 0 1 12 12v34Z"
		/><path d="M502 330v-34a12 12 0 0 1 12-12h26a12 12 0 0 1 12 12v34Z" /><path
			d="M562 330v-34a12 12 0 0 1 12-12h26a12 12 0 0 1 12 12v34Z"
		/>
	</g>

	<!-- Projector. -->
	<path
		d="M112 206 78 306M112 206l34 100M112 206v84"
		stroke="var(--color-line-strong)"
		stroke-width="7"
		stroke-linecap="round"
	/>
	<path d="M66 96 88 140M128 88l8 52" stroke="var(--color-line-strong)" stroke-width="6" />
	<circle cx="60" cy="68" r="36" fill="var(--color-accent-deep)" />
	<circle
		cx="60"
		cy="68"
		r="33"
		fill="none"
		stroke="var(--color-ink)"
		stroke-opacity="0.22"
		stroke-width="1.5"
	/>
	<g fill="var(--color-canvas)">
		<circle cx="60.0" cy="48.2" r="7.2" /><circle cx="78.8" cy="61.9" r="7.2" /><circle
			cx="71.6"
			cy="84.0"
			r="7.2"
		/><circle cx="48.4" cy="84.0" r="7.2" /><circle cx="41.2" cy="61.9" r="7.2" /><circle
			cx="60"
			cy="68"
			r="4.3"
		/>
	</g>
	<circle cx="134" cy="58" r="42" fill="var(--color-accent-deep)" />
	<circle
		cx="134"
		cy="58"
		r="39"
		fill="none"
		stroke="var(--color-ink)"
		stroke-opacity="0.22"
		stroke-width="1.5"
	/>
	<g fill="var(--color-canvas)">
		<circle cx="134.0" cy="34.9" r="8.4" /><circle cx="156.0" cy="50.9" r="8.4" /><circle
			cx="147.6"
			cy="76.7"
			r="8.4"
		/><circle cx="120.4" cy="76.7" r="8.4" /><circle cx="112.0" cy="50.9" r="8.4" /><circle
			cx="134"
			cy="58"
			r="5.0"
		/>
	</g>
	<rect x="52" y="134" width="104" height="74" rx="10" fill="var(--color-ink-soft)" />
	<rect
		x="52"
		y="134"
		width="104"
		height="74"
		rx="10"
		fill="none"
		stroke="var(--color-canvas)"
		stroke-opacity="0.2"
		stroke-width="2"
	/>
	<path d="M156 146h14v36h-14z" fill="var(--color-line-strong)" />
	<path d="M170 150h14v28h-14z" fill="var(--color-ink)" />
	<rect x="66" y="150" width="42" height="42" rx="6" fill="var(--color-canvas)" />
	<circle cx="87" cy="171" r="11" fill="var(--color-accent)" />
	<g stroke="var(--color-canvas)" stroke-width="4" stroke-linecap="round">
		<path d="M122 156h20M122 168h20M122 180h12" />
	</g>
</svg>
