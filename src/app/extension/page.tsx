import type { Metadata } from 'next'
import Link from '@/components/no-prefetch-link'
import {
  ArrowLeft,
  Download,
  Eye,
  GitBranch,
  MousePointerClick,
  Puzzle,
  ShieldCheck,
} from 'lucide-react'
import { SITE_NAME } from '@/lib/site'
import { StarOnGitHub } from '@/components/star-on-github'
import {
  EXTENSION_VERSION,
  EXTENSION_XPI_PATH,
  EXTENSION_ZIP_PATH,
} from '@/lib/extension-package'

export const metadata: Metadata = {
  title: `${SITE_NAME} browser extension — left, centre and right on any news article`,
  description:
    'The NeutralWire browser extension shows how left, centre and right outlets cover the same story while you read any news article. It is free, open source and needs no account. Mozilla review is still pending; testers can download the .xpi for Firefox or .zip for Chrome and Edge now.',
  alternates: { canonical: '/extension' },
  robots: { index: false, follow: true, noarchive: true },
  openGraph: {
    title: 'NeutralWire browser extension',
    description:
      'See how left, centre and right outlets cover the same story while you read any news article. Free, open source, no account.',
    type: 'website',
    url: '/extension',
    siteName: SITE_NAME,
  },
}

const FIREFOX_ADDON_URL =
  'https://addons.mozilla.org/firefox/addon/neutralwire-left-centre-right/'
const REPO_URL = 'https://github.com/rninej/NeutralWire'
const SOURCE_URL = `${REPO_URL}/tree/main/extension`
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

function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
      {children}
    </p>
  )
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-muted px-1 py-0.5 text-xs">{children}</code>
  )
}

export default function ExtensionPage() {
  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 lg:px-6">
      <Link
        href="/"
        className="mb-8 inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to the stories
      </Link>

      <div className="mb-3 flex items-center gap-3">
        {/* Plain img: the icon is a static file in public/extension. */}
        <img
          src="/extension/icon-128.png"
          alt=""
          width={48}
          height={48}
          className="h-12 w-12 rounded-xl"
        />
        <h1 className="text-2xl font-bold tracking-tight">
          NeutralWire browser extension
        </h1>
      </div>
      <p className="mb-2 text-sm leading-relaxed">
        The NeutralWire browser extension shows how left, centre and right
        outlets cover the same story while you read any news article.
      </p>
      <p className="mb-3 text-sm font-semibold">
        It is free, open source and needs no account.
      </p>
      <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
        NeutralWire does not write the news. The extension shows the same
        comparison the site shows, without leaving the page you are reading.
      </p>

      <div className="mb-6 flex flex-wrap gap-2 text-xs">
        <a
          href={EXTENSION_XPI_PATH}
          download
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted"
        >
          <Download className="h-4 w-4" aria-hidden />
          Download .xpi for Firefox
        </a>
        <a
          href={EXTENSION_ZIP_PATH}
          download
          className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted"
        >
          <Download className="h-4 w-4" aria-hidden />
          Download .zip for Chrome and Edge
        </a>
      </div>
      <p className="mb-6 text-xs text-muted-foreground">
        Current version: {EXTENSION_VERSION}
      </p>

      <div className="grid gap-6 sm:grid-cols-2">
        <figure className="mb-0">
          <img
            src="/extension/popup-matched.png"
            alt="NeutralWire popup on a covered article: Left 5, Centre 10, Right 4, with a lean bar and headlines from each side."
            width={384}
            height={877}
            className="h-auto w-full rounded-xl border border-border"
          />
          <figcaption className="mt-2 text-xs leading-relaxed text-muted-foreground">
            A covered article: Left 5, Centre 10, Right 4.
          </figcaption>
        </figure>
        <figure className="mb-0">
          <img
            src="/extension/popup-unmatched.png"
            alt="NeutralWire popup when the story is not in today's snapshot: the page title and a Compare this story on NeutralWire button."
            width={384}
            height={304}
            className="h-auto w-full rounded-xl border border-border"
          />
          <figcaption className="mt-2 text-xs leading-relaxed text-muted-foreground">
            A story that NeutralWire does not cover yet: one click opens a
            search for the page title.
          </figcaption>
        </figure>
      </div>

      <H2 icon={<MousePointerClick className={SECTION_ICON} />}>
        Test the download before Mozilla review
      </H2>
      <P>
        Mozilla review is still pending. This download is for testers. Firefox
        blocks unsigned add-ons by default.
      </P>
      <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
        When Mozilla approves the add-on, install it from Firefox Add-ons.
        Until then, use one of the two Firefox paths or the Chrome and Edge
        steps below.
      </p>

      <H2 icon={<Download className={SECTION_ICON} />}>
        Option 1: install from Firefox Add-ons
      </H2>
      <P>
        In review at Mozilla. When it is approved, install from{' '}
        <a
          href={FIREFOX_ADDON_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          addons.mozilla.org
        </a>
        .
      </P>
      <p className="text-xs leading-relaxed text-muted-foreground">
        The add-ons page goes live when Mozilla finishes its review. Until then,
        use option 2 or option 3 below.
      </p>

      <H2 icon={<MousePointerClick className={SECTION_ICON} />}>
        Option 2: test it now in Firefox
      </H2>
      <P>
        Firefox: download the{' '}
        <a href={EXTENSION_XPI_PATH} download className="underline">
          .xpi
        </a>
        , open <Code>about:debugging</Code>, <strong>This Firefox</strong>,{' '}
        <strong>Load Temporary Add-on</strong>, and pick the file. Firefox
        stable does not allow permanent installs of unlisted add-ons, so this
        lasts until you close the browser.
      </P>
      <P>
        To keep it installed, use a Firefox build that allows unsigned add-ons:
        open <Code>about:addons</Code>, click the gear icon, choose{' '}
        <strong>Install Add-on From File</strong>, and pick the .xpi file.
      </P>
      <P>
        Firefox 142 or later is needed. You can download the same file here:{' '}
        <a href={EXTENSION_XPI_PATH} download className="underline">
          {EXTENSION_XPI_PATH}
        </a>
        .
      </P>

      <H2 icon={<Puzzle className={SECTION_ICON} />}>
        Option 3: run it in Chrome and Edge
      </H2>
      <ol className="mb-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
        <li>
          Download the{' '}
          <a href={EXTENSION_ZIP_PATH} download className="underline">
            .zip
          </a>{' '}
          and unzip it to a folder.
        </li>
        <li>
          Open <Code>chrome://extensions</Code> in Chrome or{' '}
          <Code>edge://extensions</Code> in Edge, then turn on{' '}
          <strong>Developer mode</strong>.
        </li>
        <li>
          Click <strong>Load unpacked</strong> and pick the folder you
          unzipped.
        </li>
      </ol>
      <P>
        Chrome and Edge 121 or later are needed. You can download the same file
        here:{' '}
        <a href={EXTENSION_ZIP_PATH} download className="underline">
          {EXTENSION_ZIP_PATH}
        </a>
        .
      </P>

      <H2 icon={<Puzzle className={SECTION_ICON} />}>What it does</H2>
      <P>
        Open an article on any news site and click the NeutralWire icon. The
        popup finds the same story in today&apos;s NeutralWire snapshot and
        shows the left, centre and right split. If NeutralWire has no story for
        that page yet, the popup opens a NeutralWire search for the page title.
      </P>

      <H2 icon={<ShieldCheck className={SECTION_ICON} />}>Your privacy</H2>
      <P>
        The extension reads only the article you are on: the address and the
        title of the open tab, when you click the icon. It keeps no history. It
        sends nothing to a server.
      </P>
      <P>
        To find the story, it downloads the same public snapshot file the
        website uses from neutralwire.org, at most once a day, and keeps a copy
        on your device so that it works offline. It sends no data about you to
        NeutralWire or to anyone else. It has no account, no tracking, no ads
        and no remote code. Read the{' '}
        <Link href="/privacy" className="underline">
          privacy policy
        </Link>{' '}
        for what the website stores.
      </P>

      <H2 icon={<Eye className={SECTION_ICON} />}>What the popup shows</H2>
      <P>
        For a covered story: the outlet counts for the left, centre and right
        sides, the lean bar, up to four headlines from each side, and a button
        to open the full story on neutralwire.org. The options page has one
        switch: a small green dot on the toolbar icon when the current tab is
        covered.
      </P>

      <H2 icon={<GitBranch className={SECTION_ICON} />}>
        Free and open source
      </H2>
      <P>
        The extension is a small folder of plain JavaScript in the NeutralWire
        repository, under the MIT licence. It runs the same way in Firefox,
        Chrome and Edge. Read the code, report a bug or build it yourself.
      </P>
      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <a
          href={SOURCE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Source on GitHub
        </a>
        <a
          href={`${REPO_URL}/issues`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-md border border-border px-3 py-2 font-medium hover:bg-muted"
        >
          Open issues
        </a>
        <StarOnGitHub className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-2 font-medium hover:bg-muted" />
      </div>
    </div>
  )
}
