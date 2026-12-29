#!/usr/bin/env node
/**
 * Build the extension packages served from /extension/ on the site.
 *
 * Reads the version from extension/manifest.json and writes two files into
 * public/extension/:
 *   neutralwire-left-centre-right-<version>.xpi
 *   neutralwire-left-centre-right-<version>.zip
 *
 * Both files contain the same files as the AMO upload: manifest.json at the
 * top level, plus the scripts, pages, styles, lib/ and icons/. Screenshots and
 * the README stay out. No dependencies: a small deterministic zip writer keeps
 * the build the same on every machine.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const ROOT = process.cwd()
const SRC = path.join(ROOT, 'extension')
const OUT_DIR = path.join(ROOT, 'public', 'extension')
const INCLUDE_FILES = [
  'manifest.json',
  'background.js',
  'popup.html',
  'popup.js',
  'options.html',
  'options.js',
  'ui.css',
]
const INCLUDE_DIRS = ['lib', 'icons']

function walk(dir, rel) {
  const out = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const childRel = `${rel}/${entry.name}`
    const child = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(child, childRel))
    else if (entry.isFile()) out.push(childRel)
  }
  return out
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// Fixed DOS time/date so the package bytes stay deterministic between builds.
const DOS_TIME = 0
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1

export function buildZip(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8')
    const deflated = zlib.deflateRawSync(data, { level: 9 })
    const useDeflate = deflated.length < data.length
    const body = useDeflate ? deflated : data
    const method = useDeflate ? 8 : 0
    const crc = crc32(data)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(DOS_TIME, 10)
    local.writeUInt16LE(DOS_DATE, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    localParts.push(local, nameBuf, body)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt16LE(DOS_TIME, 12)
    central.writeUInt16LE(DOS_DATE, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(0, 38)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, nameBuf)

    offset += local.length + nameBuf.length + body.length
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, ...centralParts, end])
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'))
  if (!manifest || typeof manifest.version !== 'string' || !manifest.version.trim()) {
    throw new Error('extension/manifest.json has no version')
  }
  const version = manifest.version.trim()
  if (!/^\d+(?:\.\d+)*$/.test(version)) {
    throw new Error(`extension version is not a plain version number: ${version}`)
  }
  const names = [...INCLUDE_FILES]
  for (const dir of INCLUDE_DIRS) names.push(...walk(path.join(SRC, dir), dir))
  const entries = names.map((name) => ({
    name,
    data: fs.readFileSync(path.join(SRC, name)),
  }))
  const zip = buildZip(entries)

  fs.mkdirSync(OUT_DIR, { recursive: true })
  for (const entry of fs.readdirSync(OUT_DIR)) {
    if (/^neutralwire-left-centre-right-.*\.(xpi|zip)$/.test(entry)) {
      fs.rmSync(path.join(OUT_DIR, entry), { force: true })
    }
  }
  const base = `neutralwire-left-centre-right-${version}`
  const xpiPath = path.join(OUT_DIR, `${base}.xpi`)
  const zipPath = path.join(OUT_DIR, `${base}.zip`)
  fs.writeFileSync(xpiPath, zip)
  fs.writeFileSync(zipPath, zip)
  console.log(`[extension-packages] wrote ${base}.xpi and ${base}.zip (${entries.length} files, ${zip.length} bytes)`)
}

main()
