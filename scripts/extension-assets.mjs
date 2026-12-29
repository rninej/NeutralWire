import fs from 'node:fs'
import path from 'node:path'

/**
 * Paths and verifier for the self-hosted extension packages served from
 * /extension/ in the static export.
 */
export function extensionPackagePaths(version) {
  const v = String(version ?? '').trim()
  if (!/^\d+(?:\.\d+)*$/.test(v)) {
    throw new Error(`extension version is not a plain version number: ${version}`)
  }
  const base = `neutralwire-left-centre-right-${v}`
  return {
    version: v,
    xpi: `/extension/${base}.xpi`,
    zip: `/extension/${base}.zip`,
  }
}

/**
 * Fail the build when either extension package is missing or empty in out/.
 */
export function verifyExtensionExportAssets(outDir, version) {
  const paths = extensionPackagePaths(version)
  const urls = [paths.xpi, paths.zip]
  const missing = []
  const empty = []

  for (const url of urls) {
    const file = path.join(outDir, url.replace(/^\/+/, ''))
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      missing.push(url)
      continue
    }
    if (fs.statSync(file).size === 0) empty.push(url)
  }

  if (missing.length > 0 || empty.length > 0) {
    const details = []
    if (missing.length > 0) details.push(`missing: ${missing.join(', ')}`)
    if (empty.length > 0) details.push(`empty: ${empty.join(', ')}`)
    throw new Error(`Extension packages are not in the static export (${details.join('; ')})`)
  }

  return { checked: urls.length, files: urls, version: paths.version }
}
