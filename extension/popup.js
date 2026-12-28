/*
 * NeutralWire extension — popup.
 * Reads the active tab's URL and title, finds the story in the cached static
 * snapshot, and shows its left / centre / right split. If there is no match,
 * it offers a NeutralWire search link for the page title.
 */
(function () {
  'use strict'

  const api = globalThis.browser ?? globalThis.chrome
  const NW = globalThis.NW
  const app = document.getElementById('app')
  const MAX_PER_SIDE = 4

  function isWebUrl(url) {
    return /^https?:\/\//i.test(url || '')
  }

  function el(tag, props, children) {
    const node = document.createElement(tag)
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value == null || value === false) continue
        if (key === 'class') node.className = value
        else if (key === 'text') node.textContent = value
        else if (key === 'onclick') node.addEventListener('click', value)
        else node.setAttribute(key, value === true ? '' : value)
      }
    }
    for (const child of children || []) {
      if (child == null || child === false) continue
      node.append(child)
    }
    return node
  }

  function openTab(url) {
    return (event) => {
      event.preventDefault()
      if (url) api.tabs.create({ url })
    }
  }

  function show(node) {
    app.replaceChildren(node)
  }

  // ── Target tab ────────────────────────────────────────────────────────────

  async function getTargetTab() {
    const [active] = await api.tabs.query({ active: true, currentWindow: true })
    if (active && isWebUrl(active.url)) return active
    // The popup page was opened as a normal tab (for example while debugging):
    // use the most recently used web tab in this window instead.
    const tabs = await api.tabs.query({ currentWindow: true })
    const web = tabs.filter((tab) => isWebUrl(tab.url))
    web.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))
    return web[0] || active || null
  }

  // ── Shared pieces ─────────────────────────────────────────────────────────

  function formatTime(snapshot) {
    const when = new Date(snapshot.updatedAt || snapshot.fetchedAt || 0)
    if (Number.isNaN(when.getTime()) || !when.getTime()) return ''
    return when.toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  function snapshotNote(snapshot) {
    const time = formatTime(snapshot)
    const old = Date.now() - (snapshot.fetchedAt || 0) > NW.DAY_MS
    if (!time) return old ? 'Offline copy' : 'Snapshot'
    return (old ? 'Offline copy · ' : 'Snapshot · ') + time
  }

  function header(snapshot) {
    return el('header', { class: 'top' }, [
      el('div', { class: 'brand' }, [
        el('img', { src: 'icons/icon-32.png', alt: '', width: '20', height: '20' }),
        el('span', { text: 'NeutralWire' }),
      ]),
      el('span', { class: 'meta', text: snapshot ? snapshotNote(snapshot) : 'No snapshot yet' }),
    ])
  }

  function footer(snapshot) {
    return el('footer', { class: 'foot' }, [
      el('span', { text: snapshot ? 'Story updates every few hours' : '' }),
      el('button', {
        type: 'button',
        class: 'link',
        text: 'Settings',
        onclick: () => api.runtime.openOptionsPage(),
      }),
    ])
  }

  function leanBar(topic) {
    const segments = []
    for (const [name, count] of [
      ['left', topic.left],
      ['center', topic.center],
      ['right', topic.right],
    ]) {
      if (!count) continue
      segments.push(
        el('span', {
          class: 'seg seg-' + name,
          style: 'flex:' + count + ' 0 0',
          title: count + ' ' + name,
        })
      )
    }
    return el(
      'div',
      {
        class: 'bar',
        role: 'img',
        'aria-label':
          'Left ' + topic.left + ', centre ' + topic.center + ', right ' + topic.right + ' outlets',
      },
      segments
    )
  }

  function counts(topic) {
    const item = (name, label, count) =>
      el('span', { class: 'count count-' + name }, [el('i', { class: 'dot' }), label + ' ' + count])
    return el('div', { class: 'counts' }, [
      item('left', 'Left', topic.left),
      item('center', 'Centre', topic.center),
      item('right', 'Right', topic.right),
    ])
  }

  function column(name, label, topic) {
    const articles = (topic.articles || []).filter((article) => {
      const lean = article.leaning === 'left' || article.leaning === 'right' ? article.leaning : 'center'
      return lean === name
    })
    const children = []
    if (!articles.length) {
      children.push(el('p', { class: 'empty', text: 'No outlets' }))
    }
    for (const article of articles.slice(0, MAX_PER_SIDE)) {
      children.push(
        el(
          'a',
          {
            class: 'hit',
            href: article.link || 'https://neutralwire.org',
            target: '_blank',
            rel: 'noopener noreferrer',
            title: article.title,
            onclick: openTab(article.link),
          },
          [
            el('span', { class: 'src', text: article.source || 'Outlet' }),
            el('span', { class: 'headline', text: article.title }),
          ]
        )
      )
    }
    if (articles.length > MAX_PER_SIDE) {
      children.push(el('p', { class: 'more', text: '+' + (articles.length - MAX_PER_SIDE) + ' more' }))
    }
    return el('section', { class: 'col col-' + name }, [
      el('h2', { class: 'col-head' }, [
        el('span', { text: label }),
        el('span', { class: 'col-n', text: String(articles.length) }),
      ]),
      ...children,
    ])
  }

  // ── Views ─────────────────────────────────────────────────────────────────

  function renderLoading() {
    show(
      el('div', { class: 'view' }, [
        header(null),
        el('div', { class: 'loading' }, [
          el('div', { class: 'spinner', 'aria-hidden': 'true' }),
          el('p', { text: 'Checking today’s snapshot…' }),
        ]),
      ])
    )
  }

  function renderMatched(snapshot, hit) {
    const topic = hit.topic
    const url = NW.storyUrl(topic.id)
    show(
      el('div', { class: 'view' }, [
        header(snapshot),
        el('div', { class: 'story' }, [
          el('h1', { class: 'title', text: topic.title }),
          topic.summary ? el('p', { class: 'summary', text: topic.summary }) : null,
          leanBar(topic),
          counts(topic),
        ]),
        el('div', { class: 'actions' }, [
          el('a', {
            class: 'btn',
            href: url,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: 'Open story on NeutralWire',
            onclick: openTab(url),
          }),
        ]),
        el('div', { class: 'grid' }, [
          column('left', 'Left', topic),
          column('center', 'Centre', topic),
          column('right', 'Right', topic),
        ]),
        footer(snapshot),
      ])
    )
  }

  function renderUnmatched(snapshot, tab) {
    const title = (tab && (tab.title || tab.url) ? tab.title || tab.url : '').trim()
    const url = NW.searchUrl(title)
    show(
      el('div', { class: 'view' }, [
        header(snapshot),
        el('div', { class: 'empty-state' }, [
          el('p', { class: 'kicker', text: 'No match in today’s snapshot' }),
          el('h1', { class: 'title', text: 'This story is not on NeutralWire yet' }),
          title ? el('p', { class: 'page-title', text: title }) : null,
          el('p', {
            class: 'summary',
            text: snapshot
              ? 'NeutralWire has no story that matches this page yet. Search for this headline on the site.'
              : 'Today’s snapshot could not be loaded. Search for this headline on the site.',
          }),
          el('a', {
            class: 'btn',
            href: url,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: 'Compare this story on NeutralWire',
            onclick: openTab(url),
          }),
          el('p', { class: 'hint', text: 'Opens neutralwire.org search for this headline.' }),
        ]),
        footer(snapshot),
      ])
    )
  }

  function renderNoPage(snapshot) {
    const url = NW.SITE
    show(
      el('div', { class: 'view' }, [
        header(snapshot),
        el('div', { class: 'empty-state' }, [
          el('h1', { class: 'title', text: 'Open a news article first' }),
          el('p', {
            class: 'summary',
            text: 'NeutralWire compares the story on the page you are reading. This page is not a web article.',
          }),
          el('a', {
            class: 'btn',
            href: url,
            target: '_blank',
            rel: 'noopener noreferrer',
            text: 'Go to neutralwire.org',
            onclick: openTab(url),
          }),
        ]),
        footer(snapshot),
      ])
    )
  }

  function draw(snapshot, tab) {
    if (!tab || !isWebUrl(tab.url)) {
      renderNoPage(snapshot)
      return
    }
    const hit = NW.findStory(snapshot, { url: tab.url, title: tab.title || '' })
    if (hit) renderMatched(snapshot, hit)
    else renderUnmatched(snapshot, tab)
  }

  // ── Load ──────────────────────────────────────────────────────────────────

  async function askBackground() {
    try {
      return (await api.runtime.sendMessage({ type: 'nw-ensure-snapshot' })) || null
    } catch (err) {
      return null
    }
  }

  async function start() {
    renderLoading()
    let tab = null
    try {
      tab = await getTargetTab()
    } catch (err) {
      tab = null
    }

    const before = await NW.getState()
    if (before.snapshot) {
      draw(before.snapshot, tab)
      if (before.fresh) return
    }

    // Stale or missing: ask the background to refresh (it owns the daily
    // download). If it is not reachable, try directly; the claim lock in
    // core.js stops the two of them from downloading twice.
    const reply = await askBackground()
    if (!reply || !reply.ok) {
      try {
        await NW.ensureSnapshot()
      } catch (err) {
        // Keep the cached copy, or fall through to the no-snapshot view.
      }
    }

    const after = await NW.getState()
    const snapshot = after.snapshot || before.snapshot
    if (snapshot) draw(snapshot, tab)
    else renderUnmatched(null, tab)
  }

  start()
})()
