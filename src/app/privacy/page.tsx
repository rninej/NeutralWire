import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import { ArrowLeft, ShieldCheck, Database, Cpu, Server, Ban, Trash2, HeartHandshake } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Privacy Policy — NeutralWire',
  description:
    'Everything NeutralWire collects, where it is stored, who processes it, and how to delete it. Optional accounts, no ads, no data selling.',
  alternates: { canonical: '/privacy' },
}

const LAST_UPDATED = '29 December 2026'
const CONTACT_EMAIL = 'moneyisbroken@gmail.com'

const SECTION_ICON = 'mt-1 h-5 w-5 shrink-0 text-foreground/70'

function H2({
  icon,
  children,
}: {
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <h2 className="mb-3 mt-10 flex items-center gap-2.5 text-lg font-bold">
      {icon}
      {children}
    </h2>
  )
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <li className="mb-2 ml-4 list-disc pl-1 text-sm leading-relaxed text-muted-foreground">
      {children}
    </li>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[1fr,1.4fr] gap-3 border-b py-2.5 last:border-0 sm:grid-cols-[minmax(160px,1fr),2fr]">
      <div className="text-sm font-semibold">{k}</div>
      <div className="text-sm leading-relaxed text-muted-foreground">{v}</div>
    </div>
  )
}

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-2xl px-4 pb-20 pt-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to NeutralWire
        </Link>

        <h1 className="mt-6 text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
        <p className="mt-1 text-sm text-muted-foreground">Last updated {LAST_UPDATED}</p>

        <div className="mt-6 rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck className="h-4 w-4" />
            The short version
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            NeutralWire works <b>without an account</b> — the whole app runs on a random{' '}
            <b>device ID</b> generated in your browser. If you create an account (to sync your
            settings across devices), it holds your email and a salted password hash — never a
            name, never plaintext. We store your settings on your device, and a small set of
            anonymous stats in our database so the app can personalize your feed and show left,
            center, and right coverage. We <b>never sell or share</b> your data with advertisers,
            and we run <b>no ad or tracking networks</b>. NeutralWire is completely free: no
            payments, no subscriptions and no payment processors. You can reject all non-essential
            analytics with one tap — and wipe everything by clearing your browser&apos;s site data.
          </p>
        </div>

        <H2 icon={<Database className={SECTION_ICON} />}>1. What NeutralWire collects</H2>
        <p className="mb-4 text-sm leading-relaxed text-muted-foreground">
          When you use the app or website, the following information is processed. Everything below
          is either a random identifier, a setting you chose, or something you explicitly typed —
          nothing is bought from data brokers or sniffed from other sites.
        </p>
        <div className="rounded-xl border">
          <Row
            k="Device ID"
            v="A random ID created in your browser (e.g. d_a8f3…). It keeps your settings, interests, streaks, and referral credit attached to your device — it contains no personal information."
          />
          <Row
            k="Guest name"
            v="A randomly generated nickname (e.g. 'Curious Otter') shown in the app. You can edit it; it is never used to contact you."
          />
          <Row
            k="Your choices"
            v="Interests, category, country, themes, gradients, header style, date/format preferences, hidden topics, likes, and notification choices. Most are stored in your browser; some are synced to your device record so they follow you across visits."
          />
          <Row
            k="Account (optional)"
            v="Email address, salted password hash (or Google account ID when you use Google Sign-In), session records, AI email digest preferences, and API keys. Never your password itself."
          />
          <Row
            k="Push notifications (optional)"
            v="A browser push subscription (endpoint + keys) and your timezone, so notifications arrive at a reasonable hour."
          />
          <Row
            k="Usage analytics (optional)"
            v="Anonymous page views, referrer domain, browser, device type, operating system, approximate country, and timing. Only collected after you accept analytics in the cookie banner."
          />
          <Row
            k="Visitor count (always on, cookie-free)"
            v="NeutralWire uses GoatCounter, a cookieless analytics service, to count page views on the public site. It receives the page path and the referring site, sets no cookies and stores no IP address or personal data. The totals are shown on /stats as page views, not unique people. You can block the script with an ad blocker; the site still works."
          />
        </div>

        <H2 icon={<Database className={SECTION_ICON} />}>2. Where it is stored</H2>
        <Li>
          <b>On your device:</b> theme, gradient, header style, cookie choice, device ID, guest
          name, cached news, and local preferences (browser localStorage / cookies).
        </Li>
        <Li>
          <b>In our Firebase Realtime Database (Google, Europe region):</b> the public news cache,
          per-device records containing your settings, interests, engagement signals, timezone,
          country, analytics events (if accepted), notification subscription, and referral data —
          keyed by your random device ID. If you have an account: your email + password hash (or
          Google ID), session records, digest preferences and per-subscriber delivery state, and
          API keys. Never your password itself.
        </Li>
        <Li>
          <b>On Vercel (our host):</b> standard server logs (IP address, timestamps, user agent)
          retained briefly for security and abuse prevention, plus aggregate Web Analytics if you
          accepted them.
        </Li>

        <H2 icon={<ShieldCheck className={SECTION_ICON} />}>3. Cookies &amp; your choice</H2>
        <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
          On your first visit we show a cookie banner with exactly two options:
        </p>
        <Li>
          <b>Accept all</b> — everything above runs, including anonymous analytics that help us
          understand which features are used.
        </Li>
        <Li>
          <b>Reject non-necessary</b> — the app works fully: news feed, personalization, themes,
          notifications, referrals. Only the non-essential analytics are switched off, and nothing
          is sent before you decide — the app waits for your answer.
        </Li>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Your choice is stored on your device and applies from that moment on. The sign-in cookie
          (<code className="rounded bg-muted/60 px-1">nw_session</code>) is strictly functional —
          it keeps you logged in and is not used for tracking. To change your cookie choice later,
          clear the site&apos;s data in your browser settings (the banner reappears on your next
          visit).
        </p>

        <H2 icon={<Cpu className={SECTION_ICON} />}>4. AI features</H2>
        <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
          Neutral summaries, “Ask AI” answers and the email briefing are generated by third-party
          AI providers (Groq, Google Gemini, OpenRouter). Only{' '}
          <b>news article text and your question about the story</b> are sent to them — never your
          device ID, email, location, or usage data. Nothing in your app settings is shared with AI
          providers.
        </p>

        <H2 icon={<Server className={SECTION_ICON} />}>5. Third parties we rely on</H2>
        <Li>
          <b>Vercel</b> — hosts the app and (if accepted) aggregate Web Analytics. Their handling
          follows Vercel&apos;s privacy policy.
        </Li>
        <Li>
          <b>Google Firebase</b> — stores the news cache and the per-device and account records
          described above (servers in Europe).
        </Li>
        <Li>
          <b>GoatCounter</b> — counts public page views for /stats without cookies, without
          storing your IP address and without personal data. It follows GoatCounter&apos;s privacy
          policy.
        </Li>
        <Li>
          <b>Google (Sign-In)</b> — if you use Google Sign-In, Google verifies you and passes your
          email address and Google account ID to us. We use it only to create/log you into your
          NeutralWire account.
        </Li>
        <Li>
          <b>ipwho.is / ip-api.com</b> — convert your IP into a country, region, and city once per
          session (approximate IP-based geolocation). The result is cached on your device; your IP
          itself is not stored in our database.
        </Li>
        <Li>
          <b>News providers</b> — GDELT, Google News, Guardian, and other public news APIs supply
          story data. They are fetched server-side; they receive nothing about you.
        </Li>
        <Li>
          <b>AI providers</b> (Groq, Google, OpenRouter) — see section 4.
        </Li>
        <Li>
          <b>Resend</b> — delivers the email briefing. If you subscribe to the digest, Resend
          processes your email address and the newsletter content to send it. No other personal
          data is included, and unsubscribing stops all sends immediately.
        </Li>

        <H2 icon={<Ban className={SECTION_ICON} />}>6. What we never do</H2>
        <Li>No required accounts — the full app works anonymously on a device ID; an account is your choice.</Li>
        <Li>No payments or subscriptions — every feature is free for everyone, and we never ask for card or bank details.</Li>
        <Li>We never ask for your real name, phone number, or address — not even with an account.</Li>
        <Li>No advertising, no ad networks, no cross-site tracking pixels.</Li>
        <Li>
          No precise location — only an approximate country and city, derived from your IP. Never
          GPS, Wi-Fi positioning, or your exact street address.
        </Li>
        <Li>
          No selling, renting, or sharing of your data with anyone for marketing or any other
          purpose.
        </Li>
        <Li>No reading of anything outside this app — we only see what the app itself sends.</Li>

        <H2 icon={<Trash2 className={SECTION_ICON} />}>7. Deleting your data</H2>
        <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
          You hold the keys. To erase everything tied to your device:
        </p>
        <Li>
          <b>On the spot:</b> open your browser&apos;s site settings for neutralwire.org and choose
          &quot;Clear site data&quot; (or uninstall the app + clear data). This removes the device
          ID and every stored preference immediately — your device becomes a brand-new anonymous
          visitor.
        </Li>
        <Li>
          <b>Your account and emails:</b> sign out, then email{' '}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="font-semibold underline underline-offset-2"
          >
            {CONTACT_EMAIL}
          </a>{' '}
          from the address on the account and we will delete the account record, its digest
          entries, API keys, and every session — usually within 72 hours.
        </Li>
        <Li>
          <b>Server-side records:</b> the remaining database entries are keyed only by your old
          random device ID with no way to contact or identify you, but if you want them explicitly
          wiped, email the address above (include the ID shown in Account → Profile) and we will
          delete the record.
        </Li>

        <H2 icon={<HeartHandshake className={SECTION_ICON} />}>8. Changes &amp; contact</H2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          If this policy materially changes we will update the date at the top and, where relevant,
          show the cookie banner again. Questions or concerns? Email{' '}
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="font-semibold underline underline-offset-2"
          >
            {CONTACT_EMAIL}
          </a>
          . NeutralWire is a small, independent project — your trust is the whole product.
        </p>
      </div>
    </div>
  )
}
