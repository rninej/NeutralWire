import { goatCounterCode } from '@/lib/goatcounter'

/**
 * Server-rendered GoatCounter page-view tag.
 * Same cookieless script and site settings as the home page loader, but in
 * the HTML so fully static story/outlet pages (which ship no Next runtime)
 * still count their visits. It is only added to public content pages, not
 * /stats, counters, /embed or the extension pages.
 */
export function GoatCounterScript() {
  const code = goatCounterCode()
  if (!code) return null
  return (
    <script
      async
      src="https://gc.zgo.at/count.js"
      data-goatcounter={`https://${code}.goatcounter.com/count`}
    />
  )
}
