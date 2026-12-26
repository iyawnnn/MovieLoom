<script lang="ts">
	let { data }: { data: { tmdb: boolean } } = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; typed resolve() has no route ids for these static pages -->
<svelte:head>
	<title>Legal and sources | MovieLoom</title>
	<meta name="description" content="Data sources, licences and attributions for MovieLoom." />
</svelte:head>

<article
	class="page-narrow grid max-w-3xl gap-9 py-8 leading-relaxed text-ink-soft [&_h1]:text-ink [&_h2]:text-ink"
>
	<header class="grid gap-2">
		<h1 class="text-3xl">Legal and sources</h1>
		<p class="text-ink-muted">What MovieLoom uses, who made it and under which terms.</p>
	</header>

	<section class="grid gap-3" aria-labelledby="wikidata">
		<h2 id="wikidata" class="text-xl">Wikidata</h2>
		<p>
			Film facts come from
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://www.wikidata.org"
			>
				Wikidata
			</a>, whose data is released under the
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://creativecommons.org/publicdomain/zero/1.0/"
			>
				CC0 1.0 public domain dedication
			</a>.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="commons">
		<h2 id="commons" class="text-xl">Wikimedia Commons</h2>
		<p>
			Where a poster for a classic film comes from Wikimedia Commons, the author, licence name and a
			link to the file are shown with it. Public-domain files need no credit.
		</p>
	</section>

	{#if data.tmdb}
		<section class="grid gap-3" aria-labelledby="tmdb">
			<h2 id="tmdb" class="text-xl">TMDB</h2>
			<p>
				Descriptions, genres, keywords, credits, posters and backdrops come from
				<a
					class="underline underline-offset-4"
					rel="noopener noreferrer"
					href="https://www.themoviedb.org"
				>
					TMDB
				</a>.
				<strong>
					MovieLoom uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise
					approved by TMDB.
				</strong>
			</p>
			<p>
				TMDB keeps its rights in this content. We keep a copy for no more than six months before it
				is fetched again or removed. The film assistant also reads TMDB descriptions and keywords to
				find and check films. MovieLoom is a personal, non-commercial project; TMDB has not given
				MovieLoom a separate permission for that use.
			</p>
		</section>
	{/if}

	<section class="grid gap-3" aria-labelledby="trakt">
		<h2 id="trakt" class="text-xl">Trakt</h2>
		<p>
			Posters and backdrops come from
			<a class="underline underline-offset-4" rel="noopener noreferrer" href="https://trakt.tv">
				Trakt
			</a>.
			<strong>MovieLoom uses Trakt but is not endorsed or certified by Trakt.</strong>
		</p>
		<p>
			Trakt does not give us ownership of these images. They are kept only for as long as our Trakt
			integration is active, and they are removed if it ends. Trakt data is never sent to the AI
			model.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="youtube">
		<h2 id="youtube" class="text-xl">YouTube</h2>
		<p>
			Trailers play in the YouTube embedded player, and MovieLoom uses YouTube API Services. By
			playing a trailer you agree to the
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://www.youtube.com/t/terms"
			>
				YouTube Terms of Service
			</a>. See also the
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://policies.google.com/privacy"
			>
				Google Privacy Policy
			</a>.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="ai">
		<h2 id="ai" class="text-xl">AI: Cloudflare Workers AI and Llama</h2>
		<p>
			Recommendation wording is produced by Meta Llama 3.3 running on
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://developers.cloudflare.com/workers-ai/"
			>
				Cloudflare Workers AI
			</a>.
		</p>
		<p><strong>Built with Llama.</strong></p>
		<p>
			Llama 3.3 is licensed under the
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://www.llama.com/llama3_3/license/"
			>
				Llama 3.3 Community License
			</a>, Copyright (c) Meta Platforms, Inc. All Rights Reserved. Use is subject to the
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://www.llama.com/llama3_3/use-policy/"
			>
				Llama 3.3 Acceptable Use Policy
			</a>.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="fonts">
		<h2 id="fonts" class="text-xl">Fonts</h2>
		<p>The system font stack of your device; no web fonts are loaded.</p>
	</section>

	<section class="grid gap-3" aria-labelledby="hosting">
		<h2 id="hosting" class="text-xl">Hosting and non-commercial use</h2>
		<p>
			MovieLoom runs on the Vercel Hobby plan, which is for personal, non-commercial use. For that
			reason the site shows no ads, takes no donations and has no paid features.
		</p>
	</section>

	<p class="text-ink-muted">
		Film titles, posters and trailers belong to their owners. See also the
		<a class="underline underline-offset-4" href="/privacy">privacy policy</a> and the
		<a class="underline underline-offset-4" href="/terms">terms</a>.
	</p>
</article>
