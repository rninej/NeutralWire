import manifest from '../../extension/manifest.json'

export const EXTENSION_VERSION = manifest.version
export const EXTENSION_PACKAGE_BASE = `neutralwire-left-centre-right-${EXTENSION_VERSION}`
export const EXTENSION_XPI_PATH = `/extension/${EXTENSION_PACKAGE_BASE}.xpi`
export const EXTENSION_ZIP_PATH = `/extension/${EXTENSION_PACKAGE_BASE}.zip`
