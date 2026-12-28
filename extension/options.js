/*
 * NeutralWire extension — options.
 * One switch: show the toolbar badge when the current tab's story is covered.
 * Default: on. Stored in browser.storage.sync.
 */
(function () {
  'use strict'

  const api = globalThis.browser ?? globalThis.chrome
  const box = document.getElementById('showBadge')
  const status = document.getElementById('status')

  function syncAria() {
    box.setAttribute('aria-checked', box.checked ? 'true' : 'false')
  }

  async function load() {
    try {
      const stored = await api.storage.sync.get({ showBadge: true })
      box.checked = stored.showBadge !== false
    } catch (err) {
      box.checked = true
    }
    syncAria()
  }

  box.addEventListener('change', async () => {
    syncAria()
    try {
      await api.storage.sync.set({ showBadge: box.checked })
      status.textContent = box.checked ? 'Saved: badge on' : 'Saved: badge off'
    } catch (err) {
      status.textContent = 'Could not save this setting.'
    }
  })

  load()
})()
