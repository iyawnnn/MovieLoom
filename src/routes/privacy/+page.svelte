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
			You can browse without an account. To keep a library you create one with your email and a
			password, or with Google. From Google we receive and store your name, email address and avatar
			image address. With a password we store your name, your email address and a scrambled form of
			the password (a salted hash). We cannot read the password itself, and we never see your Google
			password.
		</p>
	</section>

	<section class="grid gap-3" aria-labelledby="stored">
		<h2 id="stored" class="text-xl">What we store</h2>
		<ul class="list-disc space-y-1 pl-6">
			<li>
				Your profile: name, email, whether the email is confirmed, and an avatar if you use Google.
			</li>
			<li>Your library: watchlist, watched films, favorites and ratings. It is private to you.</li>
			<li>
				Sessions: a cookie that keeps you signed in, and its record on our server with the IP
				address and browser type it was started from.
			</li>
			<li>
				Sign-in limits: a short-lived count of attempts by IP address, to stop password guessing.
				Old counts are removed as new ones come in.
			</li>
			<li>
				One-time links: a scrambled record of each password link, valid for one hour. We also count
				account emails under a scrambled form of the address.
			</li>
			<li>
				Usage counters: how many AI requests were made today, keyed by a hash of the IP address, so
				the free daily allowance is shared fairly. These counters do not hold the IP address itself.
			</li>
		</ul>
		<p>
			Your recent searches are kept in your own browser, not on our server. You can remove them on
			the search page, and signing out clears them. If you refresh For You, the films it has shown
			are remembered in that browser tab until you close it or sign out.
		</p>
		<p>We do not store your chat messages. There is no analytics or advertising tracking.</p>
	</section>

	<section class="grid gap-3" aria-labelledby="email">
		<h2 id="email" class="text-xl">Emails</h2>
		<p>
			We email you only about your account: to confirm your address, to let you choose a password,
			or to tell you someone tried to register with your address. Resend delivers these emails, so
			it receives your address and the message. See
			<a
				class="underline underline-offset-4"
				rel="noopener noreferrer"
				href="https://resend.com/legal/privacy-policy"
			>
				Resend's privacy policy
			</a>. We send no newsletters.
		</p>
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
