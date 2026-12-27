<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; typed resolve() has no route ids for these static pages -->
<svelte:head>
	<title>About | MovieLoom</title>
	<meta
		name="description"
		content="MovieLoom is a personal, non-commercial guide to Filipino and world cinema."
	/>
</svelte:head>

<article
	class="page-narrow grid max-w-3xl gap-9 py-8 leading-relaxed text-ink-soft [&_h1]:text-ink [&_h2]:text-ink"
>
	<header class="grid gap-2">
		<h1 class="text-3xl">About MovieLoom</h1>
	</header>

	<section class="grid gap-3" aria-labelledby="what">
		<h2 id="what" class="text-xl">What it is</h2>
		<p>
			MovieLoom is a film guide. You can browse films, find similar ones, keep a watchlist, mark
			what you have watched, rate films and ask for recommendations. English titles come first, with
			the original title beside them.
		</p>
		<p>
			It is a personal, non-commercial project. It has no ads, no donations and no paid features,
			and it is not run by a company.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="how">
		<h2 id="how" class="text-xl">How recommendations are made</h2>
		<p>
			Similar films and the shelves on the home page are chosen by ordinary rules over the film
			catalog: genre, director, cast, era and what you have watched or rated. No AI is needed for
			them.
		</p>
		<p>
			The assistant on the Ask page is grounded. We first pick a short list of real films from our
			own catalog, then an AI model may only choose among them and explain why. If it names
			something that is not on the list, the answer is discarded. When the AI is unavailable or its
			daily allowance is used up, you still get the list, without the chat wording.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="data">
		<h2 id="data" class="text-xl">Where the data comes from</h2>
		<ul class="list-disc space-y-1 pl-6">
			<li>
				Film and TV facts (titles, years, directors, cast, genres): Wikidata, updated on a schedule.
			</li>
			<li>
				Descriptions, genres, keywords, credits, posters and backdrops: TMDB when it is on, with
				Trakt and Wikimedia Commons as fallbacks.
			</li>
			<li>Trailers: YouTube, shown only when you press play.</li>
			<li>Recommendation wording: an AI model on Cloudflare Workers AI.</li>
		</ul>
		<p>
			Data can be wrong or missing. Full credits and licences are on the
			<a class="underline underline-offset-4" href="/legal">Sources & Credits</a> page.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="more">
		<h2 id="more" class="text-xl">Your data</h2>
		<p>
			Signing in is optional, with your email or with Google. See the
			<a class="underline underline-offset-4" href="/privacy">privacy policy</a> and the
			<a class="underline underline-offset-4" href="/terms">terms</a>.
		</p>
	</section>
</article>
