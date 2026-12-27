# Email setup (Resend)

Email and password accounts need working email: to confirm an address and to recover a password. Until both variables below are set, the site offers Google only and the password endpoints refuse every request.

Resend's free plan covers 100 emails a day, 3,000 a month and 3 domains. No card is needed. The app stops itself at 90 a day.

## 1. Try it with your own address (no domain needed)

1. Create an account at resend.com **with the email address you will test with**.
2. API Keys, Create API key: name `movieloom-preview`, permission **Sending access**.
3. Vercel, project `movieloom-v2`, Settings, Environment Variables. Add both for **Preview**, branch `v2`, marked **Sensitive**:
   - `RESEND_API_KEY`: the key
   - `EMAIL_FROM`: `MovieLoom <onboarding@resend.dev>`
4. Redeploy the latest `v2` preview, and open it at the stable address that `ORIGIN` holds. Emailed links point there.

With this sender Resend delivers **only to the address of your Resend account**. Anyone else would wait for an email that never comes, so the app ignores this sender in production.

## 2. Let everyone register (a domain you own)

`*.vercel.app` cannot be used: Resend needs DNS records that only a domain's owner can add.

1. Resend, Domains, Add domain. A subdomain such as `mail.example.com` keeps your main domain's reputation separate.
2. Add the DNS records Resend shows (SPF, DKIM and the MX for bounces) at your DNS provider, then Verify.
3. Leave **click tracking and open tracking off**: tracking rewrites links, and these links carry secrets.
4. Add a DMARC record: `_dmarc`, TXT, `v=DMARC1; p=none;`.
5. Set `EMAIL_FROM` to `MovieLoom <hello@mail.example.com>` and redeploy.

## Check it

Register, confirm, sign in, sign out, use Forgot password, then on Account change the password and connect Google. If an email does not arrive, look at Resend's Emails list; the server logs only a status code (`mail not sent 403` means the sender is not allowed to write to that address).
