<!-- eslint-disable svelte/no-navigation-without-resolve -- no base path is configured; typed resolve() has no route ids for these static pages -->
<svelte:head>
	<title>Privacy | MovieLoom</title>
	<meta name="description" content="What MovieLoom stores about you and who processes it." />
</svelte:head>

<article
	class="page-narrow grid max-w-3xl gap-9 py-8 leading-relaxed text-ink-soft [&_h1]:text-ink [&_h2]:text-ink"
>
	<header class="grid gap-2">
		<h1 class="text-3xl">Privacy policy</h1>
		<p class="text-ink-muted">
			MovieLoom is a personal project. This page says plainly what it keeps and who else touches it.
		</p>
	</header>

	<section class="grid gap-3" aria-labelledby="signin">
		<h2 id="signin" class="text-xl">Signing in</h2>
		<p>
			You can browse without an account. To keep a library you sign in with Google. There are no
			passwords. From the provider we receive and store your name, email address and avatar image
			address.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="stored">
		<h2 id="stored" class="text-xl">What we store</h2>
		<ul class="list-disc space-y-1 pl-6">
			<li>Your profile from the provider: name, email, avatar.</li>
			<li>Your library: watchlist, watched films, favorites and ratings. It is private to you.</li>
			<li>Sessions: a cookie that keeps you signed in, and its record on our server.</li>
			<li>
				Usage counters: how many AI requests were made today, keyed by a hash of the IP address, so
				the free daily allowance is shared fairly. The IP address itself is not stored.
			</li>
		</ul>
		<p>We do not store your chat messages. There is no analytics or advertising tracking.</p>
	</section>

	<section class="grid gap-3" aria-labelledby="ai">
		<h2 id="ai" class="text-xl">AI messages</h2>
		<p>
			When you ask the assistant a question, your message and a short list of films from our catalog
			are sent to Cloudflare Workers AI, which runs the model. We do not control how long Cloudflare
			keeps what it processes; see
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://www.cloudflare.com/privacypolicy/"
			>
				Cloudflare's privacy policy
			</a>. Do not put personal information in your questions.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="youtube">
		<h2 id="youtube" class="text-xl">Trailers and YouTube</h2>
		<p>
			MovieLoom uses YouTube API Services. Trailers use the privacy-enhanced player
			(youtube-nocookie.com) and load only after you press play. Nothing is sent to YouTube before
			that. Once a trailer plays, YouTube's terms and the
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://policies.google.com/privacy"
			>
				Google Privacy Policy
			</a>
			apply.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="images">
		<h2 id="images" class="text-xl">Posters and stills</h2>
		<p>
			Most artwork loads directly from TMDB's image servers (image.tmdb.org), so TMDB can see your
			IP address and browser type, as with any site that hosts images. We do not tell TMDB which
			page you are on or who you are. See
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://www.themoviedb.org/privacy-policy"
			>
				TMDB's privacy policy
			</a>.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="control">
		<h2 id="control" class="text-xl">Export and delete</h2>
		<p>
			From your <a class="underline underline-offset-4" href="/account">account page</a> you can download
			everything we hold about you as a file, or delete your account. Deleting removes your profile, library
			and sessions.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="hosting">
		<h2 id="hosting" class="text-xl">Where it runs</h2>
		<p>
			The site runs on Vercel and its data on Neon (Postgres). Both process requests on our behalf.
			We do not sell personal data.
		</p>
	</section>

	<p class="text-ink-muted">
		More about sources on <a class="underline underline-offset-4" href="/legal">
			Sources & Credits
		</a>.
	</p>
</article>
