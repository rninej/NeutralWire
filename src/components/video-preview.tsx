'use client'

/**
 * video-preview.tsx — the experimental big-card video preview.
 *
 * Enabled from /debug (featureFlags/videoPreview) and passed to EVERY
 * card with a large image (the hero cards + the desktop magazine grid —
 * user: "for every news which has the large news card, load them too
 * when I scroll down"). Behaviour (user spec, refined):
 *
 *   1. The card's image renders normally — and stays normal. NOTHING
 *      is shown while the video resolves or buffers: no "Finding
 *      video…" chip, no black box, no spinner (user: "make it not show
 *      that it is loading video, and only show video once it has fully
 *      loaded in the background — do not show the black screen with
 *      loading animation"). The player mounts INVISIBLE (opacity 0,
 *      over the photo) and only fades in once it is genuinely PLAYING.
 *   2. The video resolves the MOMENT the image is sufficiently on
 *      screen (IntersectionObserver ≥ 50% — the 0.8s dwell was
 *      removed, user: "show it as fast as possible"; a card the user
 *      is actively scrolling past never triggers it). We fetch the
 *      story's video (/api/video with the user's hl=/gl= locale so the
 *      video is in the user's language — UK → English). A two-slot
 *      semaphore keeps a fast scroll from firing a dozen resolutions.
 *      While an article sheet is open, no preview player mounts (a
 *      video must never roll behind the sheet) — see the store.
 *   3. LANDSCAPE PREFERRED, SHORTS ALLOWED (user spec): the RESOLVER
 *      ranks landscape candidates strictly ahead of portrait ones (a
 *      story with any landscape coverage resolves a landscape video —
 *      "try harder to fetch videos which are in landscape mode"), but
 *      a portrait short-form video is no longer a rejection: when a
 *      Short is what the story has, the big card shows it too (user:
 *      "make it so the big cards show short form videos too"),
 *      letterboxed inside the image box. No client-side aspect gate
 *      remains.
 *   4. When the video starts, it plays INSIDE the image MUTED BY
 *      DEFAULT (user spec: "make it so the video previews it is mute by
 *      default") — muted autoplay is never policy-blocked. The ONLY path
 *      to sound is the corner SOUND button (its press is the user
 *      gesture the policy requires), and only one preview is audible
 *      at a time (audio lease, see the store).
 *   5. TAPPING THE VIDEO pauses/unpauses the PREVIEW — it never opens
 *      the article (user: "click/pause/unpause the video preview without
 *      opening the article"). The overlay takes the whole image while
 *      the video rolls; only the BANNER under it (the card's text) opens
 *      the article, WITH THE VIDEO ALREADY PLAYING: that tap arms the
 *      handoff (carrying the preview's current position) and TopicDetail
 *      starts playing it immediately. The card's own player is paused
 *      at arm time, and every live preview pauses/resumes as the
 *      article opens/closes. Cards WITHOUT a rolling preview (flag off,
 *      known miss, or still resolving) keep the classic behaviour: any
 *      click on the card or its image opens the article.
 *   6. Scrolling the card off screen UNLOADS the player (no bandwidth
 *      burn); scrolling back re-plays it without re-fetching. A
 *      "no video" outcome is remembered for the tab session.
 *   7. A small "WATCH" chip sits in the image's bottom-left corner
 *      whenever the preview isn't rolling (user: "ONLY for the large
 *      news cards show the play button in the bottom left corner, so
 *      people know you can watch too") — the SOUND button takes over
 *      the corner while the video plays. Known misses drop it.
 *
 * The whole feature rides behind the videoWatch flag too — /api/video
 * refuses while the master video feature is off.
 */

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Play, Volume1, VolumeX } from 'lucide-react'
import { loadYouTubeIframeApi, type YTPlayer } from '@/lib/youtube-player'
import {
  acquirePreviewSlot,
  armLateIfRequested,
  isArticleSheetOpen,
  markPreviewFetchPending,
  markPreviewFetchSettled,
  markPreviewPlaying,
  onArticleOpenChange,
  pausePreviewNow,
  releasePreviewAudio,
  registerPreviewControls,
  resumePreviewNow,
  setPreviewAudible,
  videoLocaleParams,
  type ResolvedVideo,
} from '@/lib/video-preview-store'

/** User spec: "remove the 0.8 second wait from the preview and show it
 *  as fast as possible" — the video resolves the moment the card is
 *  sufficiently on screen (no dwell timer). The ≥50% visibility gate
 *  itself stays: an off-screen card still never arms. */
const DWELL_MS = 0

/** User spec: preview sound at half of normal volume. */
const PREVIEW_VOLUME = 50 // percent (YouTube) — 0.5 for <video>

/** sessionStorage key prefix — remembers a known miss for this tab. */
const MISS_KEY = 'nw:vpreview-miss:'

function hadMiss(topicId: string): boolean {
  try {
    return sessionStorage.getItem(MISS_KEY + topicId) === '1'
  } catch {
    return false
  }
}

function markMiss(topicId: string) {
  try {
    sessionStorage.setItem(MISS_KEY + topicId, '1')
  } catch {
    // private mode etc. — just refetch next time
  }
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const

/** ── YouTube player (via the official IFrame API) ──
 *
 * Mounts hidden; the parent fades the whole overlay in only when this
 * reports PLAYING. MUTED BY DEFAULT (user spec) — muted autoplay is
 * never policy-blocked, so there is no audible-autoplay fallback path
 * at all. The ONLY way sound ever comes on is the preview's SOUND
 * button (see the store's setPreviewAudible — the button press is the
 * user gesture the autoplay policy requires). */
function YouTubePreviewPlayer({
  topicId,
  videoId,
  onPlaying,
  onMutedChange,
  onDead,
}: {
  topicId: string
  videoId: string
  onPlaying: (muted: boolean) => void
  onMutedChange: (muted: boolean) => void
  /** The video can't play (embed-disallowed etc.) — videoId lets the
   *  parent report it to the resolver and swap to the next candidate. */
  onDead: (videoId: string | null) => void
}) {
  const hostRef = React.useRef<HTMLDivElement | null>(null)
  const playerRef = React.useRef<YTPlayer | null>(null)
  // Whether the SOUND button made this preview audible (the only path
  // to sound — previews start muted, always).
  const audibleRef = React.useRef(false)

  React.useEffect(() => {
    let cancelled = false
    let reported = false

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return
        const player = new YT.Player(hostRef.current, {
          videoId,
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 1,
            // MUTED BY DEFAULT (user spec) — the Sound button is the
            // only path to preview audio.
            mute: 1,
            controls: 0,
            loop: 1,
            playlist: videoId,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            fs: 0,
            iv_load_policy: 3,
            disablekb: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return
              // MUTED BY DEFAULT (user spec: "make it so the video
              // previews it is mute by default") — no audio lease, no
              // audible-autoplay gamble: muted playback always works,
              // and the corner SOUND button (a real user gesture) is
              // the only thing that ever turns sound on.
              e.target.mute()
              e.target.playVideo()
            },
            onStateChange: (e) => {
              if (cancelled) return
              if (e.data === 1 /* PLAYING */) {
                if (!reported) {
                  reported = true
                  onPlaying(!audibleRef.current)
                }
              }
            },
            onAutoplayBlocked: () => {
              // Muted autoplay is essentially never blocked — but if a
              // browser still reports it, keep retrying muted.
              if (cancelled) return
              try {
                playerRef.current?.mute()
                playerRef.current?.playVideo()
              } catch {
                // silent
              }
            },
            onError: () => {
              // 101/150 = the owner disallows embedding — the parent
              // reports the dead video and swaps to the next candidate.
              if (!cancelled) onDead(videoId)
            },
          },
        })
        playerRef.current = player
      })
      .catch(() => {
        // IFrame API unavailable — no preview (never a black box).
        if (!cancelled) onDead(null)
      })

    // Article-open silencing, the handoff's startAt, the tap-to-pause
    // toggle (pausePreviewNow/resumePreviewNow) and the SOUND BUTTON all
    // route through the store's registered controls while this player
    // is alive.
    const unregister = registerPreviewControls(topicId, {
      pause: () => {
        try {
          playerRef.current?.pauseVideo()
        } catch {
          // silent
        }
      },
      resume: () => {
        try {
          playerRef.current?.playVideo()
        } catch {
          // silent
        }
      },
      getTime: () => {
        try {
          return playerRef.current?.getCurrentTime() ?? 0
        } catch {
          return 0
        }
      },
      // The SOUND BUTTON path (user: "only in the preview video make it
      // show a sound button which i can press to turn on sound") — the
      // press is the user gesture the autoplay policy needs, so the
      // un-mute reliably sticks.
      setAudible: (on: boolean) => {
        if (on) {
          // The store already forced the audio lease to THIS topic
          // before calling — no claim needed, just un-mute at half
          // volume (re-asserting play() nudges iOS's parked audio
          // pipeline live inside the gesture).
          audibleRef.current = true
          try {
            playerRef.current?.unMute()
            playerRef.current?.setVolume(PREVIEW_VOLUME)
            playerRef.current?.playVideo()
          } catch {
            // player died — silent
          }
          onMutedChange(false)
        } else {
          audibleRef.current = false
          try {
            playerRef.current?.mute()
          } catch {
            // silent
          }
          onMutedChange(true)
        }
      },
    })

    return () => {
      cancelled = true
      unregister()
      releasePreviewAudio(topicId)
      try {
        playerRef.current?.destroy()
      } catch {
        // silent
      }
      playerRef.current = null
    }
     
  }, [videoId, topicId])

  return (
    // The API REPLACES the inner host div with its iframe — so the
    // sizing classes live on this stable outer wrapper.
    <div className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full">
      <div ref={hostRef} />
    </div>
  )
}

/** ── Native <video> player (RSS source videos) ──
 *
 * Waits until the browser can play through (buffered enough), then
 * plays MUTED BY DEFAULT — hidden until the parent fades it in on the
 * `playing` event (the corner SOUND button is the only path to audio,
 * exactly like the YouTube player). Portrait (short-form) videos are
 * fine: the element letterboxes inside the image box (object-contain)
 * instead of being cropped or rejected. */
function NativePreviewPlayer({
  topicId,
  url,
  onPlaying,
  onMutedChange,
  onDead,
}: {
  topicId: string
  url: string
  onPlaying: (muted: boolean) => void
  onMutedChange: (muted: boolean) => void
  onDead: () => void
}) {
  const ref = React.useRef<HTMLVideoElement | null>(null)
  const audibleRef = React.useRef(false)
  const startedRef = React.useRef(false)

  const startPlayback = () => {
    const el = ref.current
    if (!el || startedRef.current) return
    startedRef.current = true
    // MUTED BY DEFAULT (user spec: "make it so the video previews it is
    // mute by default") — no lease, no audible-autoplay gamble: muted
    // playback always works, and the corner SOUND button (a real user
    // gesture) is the only thing that ever turns sound on.
    el.muted = true
    el.play().catch(() => {
      // even muted failed — hotlink protection etc.
      onDead()
    })
  }

  // Article-open silencing, the handoff's startAt, the tap-to-pause
  // toggle (pausePreviewNow/resumePreviewNow) and the SOUND BUTTON all
  // route through the store's registered controls.
  const controlsRef = React.useRef<HTMLVideoElement | null>(null)
  React.useEffect(() => {
    const el = controlsRef.current
    if (!el) return
    return registerPreviewControls(topicId, {
      pause: () => el.pause(),
      resume: () => {
        el.play().catch(() => {
          // un-muted resume can be blocked — try muted so the card at
          // least keeps moving
          el.muted = true
          el.play().catch(() => {
            // dead — the card's own error path takes over
          })
        })
      },
      getTime: () => el.currentTime || 0,
      // The preview's SOUND BUTTON path — the press is the user gesture
      // the autoplay policy needs, so audible play() here reliably
      // sticks (user: "only in the preview video make it show a sound
      // button which i can press to turn on sound").
      setAudible: (on: boolean) => {
        if (on) {
          el.muted = false
          el.volume = PREVIEW_VOLUME / 100
          audibleRef.current = true
          onMutedChange(false)
          // If the policy STILL refuses (rare), fall back to muted so
          // the preview keeps rolling instead of freezing.
          el.play().catch(() => {
            el.muted = true
            audibleRef.current = false
            onMutedChange(true)
            el.play().catch(() => {})
          })
        } else {
          el.muted = true
          audibleRef.current = false
          onMutedChange(true)
        }
      },
    })
  }, [topicId])

  return (
    <video
      ref={(el) => {
        ref.current = el
        controlsRef.current = el
      }}
      src={url}
      // Preload in the background — invisible until it can truly play.
      preload="auto"
      playsInline
      loop
      // object-contain: a portrait short letterboxes inside the image
      // box instead of being center-cropped (user: big cards show
      // short-form videos too).
      className="absolute inset-0 h-full w-full object-contain"
      onLoadedMetadata={() => {
        // "Fully loaded" proxy: enough buffer to play through without
        // stalling → start (still invisible until `playing` fires).
        ref.current?.addEventListener('canplaythrough', startPlayback, { once: true })
        // Some servers never let canplaythrough fire (no length hint) —
        // canplay is the pragmatic floor.
        ref.current?.addEventListener('canplay', startPlayback, { once: true })
      }}
      onPlaying={() => onPlaying(!audibleRef.current)}
      onError={onDead}
      onEnded={() => {
        startedRef.current = false
      }}
    />
  )
}

/** The overlay: hidden while resolving/buffering, faded in when playing. */
export function HeroVideoPreview({
  topicId,
  autoResolve = false,
}: {
  topicId: string
  /** Top card only: resolve when visible. Other cards need hover or tap. */
  autoResolve?: boolean
}) {
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  // Non-top cards resolve only after a hover or a tap on the card.
  const [userArmed, setUserArmed] = React.useState(false)
  React.useEffect(() => {
    if (autoResolve || userArmed) return
    const el = containerRef.current?.parentElement
    if (!el) return
    const arm = () => setUserArmed(true)
    el.addEventListener('pointerenter', arm)
    el.addEventListener('pointerdown', arm)
    el.addEventListener('touchstart', arm, { passive: true })
    return () => {
      el.removeEventListener('pointerenter', arm)
      el.removeEventListener('pointerdown', arm)
      el.removeEventListener('touchstart', arm)
    }
  }, [autoResolve, userArmed])
  // ≥50% on screen (updated by the IntersectionObserver).
  const [visible, setVisible] = React.useState(false)
  // Resolved video (null until found).
  const [video, setVideo] = React.useState<ResolvedVideo | null>(null)
  // The player is genuinely PLAYING → fade the overlay in.
  const [playing, setPlaying] = React.useState(false)
  // Muted state — previews are MUTED BY DEFAULT (user spec) until the
  // corner SOUND button turns them on (chip icon only).
  const [muted, setMuted] = React.useState(true)
  // The USER paused the preview by tapping the video (user: "click/
  // pause/unpause the video preview without opening the article").
  // `playing` stays true (the overlay + frozen frame stay visible) —
  // this only swaps the corner chip to Play and the next tap resumes.
  const [userPaused, setUserPaused] = React.useState(false)
  // A miss (no video for this story) — hides the Watch affordance too.
  const [missed, setMissed] = React.useState(false)
  // An article sheet is open — no NEW preview player mounts (a video
  // must never roll behind the sheet while the user watches the
  // article: user: "the video doesn't play in the article and i find out
  // it is still playing on the main page"). A player that was ALREADY
  // rolling when the sheet opened stays mounted and paused (the store
  // pauses it) so it can RESUME at its position when the article closes
  // — instead of restarting from zero.
  const [sheetOpen, setSheetOpen] = React.useState(false)
  const [holdMounted, setHoldMounted] = React.useState(false)
  const playingRef = React.useRef(false)
  React.useEffect(() => {
    playingRef.current = playing
  }, [playing])
  // One attempt per topic per session — never refetch after the first try.
  const triedRef = React.useRef(false)
  // Dead-video swaps (embed-disallowed candidates) — the client
  // accumulates the rejected ids, the resolver excludes them, and up to
  // three swaps hunt for an embeddable candidate (finance stories often
  // have 2-3 blocked videos from Bloomberg/Reuters/CGTN before an
  // embeddable one ranks). After that the card is a miss for the
  // session; the server-side dead list persists for everyone else.
  const deadIdsRef = React.useRef<string[]>([])

  // A sound-button press in progress: where it started + what the button
  // DISPLAYED when pressed. MOBILE-FIRST (user: "the sound button
  // doesn't work well on mobile"): the toggle now runs at POINTERUP with
  // tap-vs-swipe detection — a `click` on touch devices can be canceled
  // by the browser (a slight finger drift makes the tap a scroll →
  // pointercancel, no click ever fires) which is exactly why the button
  // felt dead on phones. The press/release pair is immune: a clean tap
  // always ends in pointerup on the button, and a swipe/scroll (fired
  // pointercancel, or drifted > 12px) never toggles. The DISPLAYED state
  // is captured at pointerdown so the release respects what the user
  // SAW (displayed muted → intent ON).
  const soundPressRef = React.useRef<{
    x: number
    y: number
    displayedMuted: boolean
  } | null>(null)

  // A video-surface tap in progress (tap-to-pause/unpause): where + when
  // it started. Same mobile-first discipline as the sound button — the
  // toggle runs at POINTERUP with tap-vs-swipe (> 12px drift) and
  // tap-vs-hold (> 400ms = the card's long-press, which opens the
  // context app bar instead) detection, so a scroll, a swipe-dismiss or
  // a hold NEVER toggles the video — only a clean tap does.
  const tapPressRef = React.useRef<{
    x: number
    y: number
    t: number
  } | null>(null)

  // ── Article-open tracking (reactive — see the store) ──
  React.useEffect(() => {
    setSheetOpen(isArticleSheetOpen())
    return onArticleOpenChange(setSheetOpen)
  }, [])
  // When the sheet opens: a playing preview is HELD (mounted + paused,
  // resuming at its position on close); a resolving/buffering one is
  // gated off entirely (mounts fresh after the close — it had never
  // started, so nothing is lost).
  React.useEffect(() => {
    if (sheetOpen) setHoldMounted(playingRef.current)
    else setHoldMounted(false)
  }, [sheetOpen])

  // ── Visibility tracking ──
  React.useEffect(() => {
    const el = containerRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          setVisible(entry.intersectionRatio >= 0.5)
        }
      },
      { threshold: [0, 0.5, 1] },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // ── The player rejected the video (embed-disallowed, etc.) — report
  //    every rejected id and swap to the next candidate (up to three
  //    times); exhausted or a miss response → mark the card a miss. ──
  const handleDead = (deadVideoId: string | null) => {
    setPlaying(false)
    setUserPaused(false)
    if (!deadVideoId || deadIdsRef.current.includes(deadVideoId) || deadIdsRef.current.length >= 3) {
      setVideo(null)
      markMiss(topicId)
      setMissed(true)
      return
    }
    deadIdsRef.current = [...deadIdsRef.current, deadVideoId]
    ;(async () => {
      try {
        const locale = videoLocaleParams()
        const dead = deadIdsRef.current.map((id) => encodeURIComponent(id)).join(',')
        const res = await fetch(
          `/api/video/${encodeURIComponent(topicId)}?${locale}&dead=${dead}`,
        )
        const data = (await res.json()) as ResolvedVideo & { aspect?: number }
        // Any aspect is accepted — portrait shorts preview too now
        // (the resolver ranks landscape ahead, but a Short beats no
        // preview at all).
        if (
          data?.ok &&
          data.kind === 'youtube' &&
          data.videoId &&
          !deadIdsRef.current.includes(data.videoId)
        ) {
          markPreviewPlaying(topicId, data)
          setVideo(data)
        } else {
          setVideo(null)
          markMiss(topicId)
          setMissed(true)
        }
      } catch {
        setVideo(null)
        markMiss(topicId)
        setMissed(true)
      }
    })()
  }

  // ── Reset the fade-in when the card leaves the screen — scrolling
  // back remounts a fresh player that must buffer again before it can
  // fade in (otherwise the overlay would flash black over the photo). ──
  React.useEffect(() => {
    if (!visible) {
      setPlaying(false)
      // The remounted player starts MUTED again (default) and
      // auto-rolls — the manual pause does not survive a scroll-away.
      setMuted(true)
      setUserPaused(false)
    }
  }, [visible])

  // ── Resolve the video (once, throttled, locale-aware) — as soon as
  //    the card is on screen (user: "remove the 0.8 second wait from
  //    the preview and show it as fast as possible"). The fetch is
  //    registered as PENDING in the store while in flight: if the user
  //    taps the card mid-flight, the article that opens gets handed the
  //    video the moment it lands (late handoff). ──
  React.useEffect(() => {
    if (!visible || triedRef.current || hadMiss(topicId)) return
    if (!autoResolve && !userArmed) return
    const arm = () => {
      triedRef.current = true
      markPreviewFetchPending(topicId)
      ;(async () => {
        const release = await acquirePreviewSlot()
        try {
          const locale = videoLocaleParams()
          const res = await fetch(
            `/api/video/${encodeURIComponent(topicId)}?${locale}`,
          )
          const data = (await res.json()) as ResolvedVideo & { ok: boolean; reason?: string; aspect?: number }
          if (data?.ok && data.kind) {
            // Any aspect previews now — the RESOLVER already ranks
            // landscape candidates ahead of portrait ones, and a
            // short-form video is a valid big-card preview (user spec).
            const resolved: ResolvedVideo = data
            // Tapping this card while the video is previewing opens the
            // article with the video already rolling.
            markPreviewPlaying(topicId, resolved)
            setVideo(resolved)
            // The card may have been tapped while this fetch was in
            // flight — its article is open and waiting for THIS.
            armLateIfRequested(topicId, resolved)
          } else {
            markMiss(topicId)
            setMissed(true)
          }
        } catch {
          markMiss(topicId)
          setMissed(true)
        } finally {
          markPreviewFetchSettled(topicId)
          release()
        }
      })()
    }
    // DWELL_MS = 0 → resolve immediately (still after the visibility
    // gate — an off-screen card never arms); a positive DWELL_MS keeps
    // the resettable dwell timer for future tuning.
    if (DWELL_MS > 0) {
      const timer = setTimeout(arm, DWELL_MS)
      return () => clearTimeout(timer)
    }
    arm()
  }, [visible, topicId, autoResolve, userArmed])

  // ── Unmount: release any audio lease (the resolved-video handoff
  // marker intentionally survives — a tap right after the preview faded
  // still opens the article with the video rolling). ──
  React.useEffect(() => {
    return () => {
      releasePreviewAudio(topicId)
    }
  }, [topicId])

  // While an article sheet is open no NEW player mounts (a video must
  // never roll behind the sheet); a player that was already rolling is
  // HELD mounted + paused (resumes at position on close). Scrolling the
  // card off screen unloads the player — scrolling back remounts a fresh
  // one that must buffer again before it can fade in (otherwise the
  // overlay would flash black over the photo).
  const active = Boolean(video && visible && (!sheetOpen || holdMounted))

  return (
    <div ref={containerRef} className="pointer-events-none absolute inset-0 z-[1]">
      {/* Watch affordance (bottom-left, ONLY on these large cards —
          user: "so people know you can watch too"). Rendered while no
          video is rolling (the PREVIEW chip takes the corner once it
          is) and dropped for known misses. pointer-events pass through
          to the card: tapping opens the article, as always. */}
      {!playing && !missed && !sheetOpen && (
        <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/70 py-[3px] pl-1.5 pr-2 backdrop-blur-[2px]">
          <Play className="h-3 w-3 fill-current text-white/80" />
          <span className="text-[8px] font-extrabold uppercase leading-none tracking-[0.14em] text-white/90">
            Watch
          </span>
        </div>
      )}
      {/* The player mounts over the photo INVISIBLE and only fades in
          when it is genuinely playing — the image is never replaced by
          a black loading box. */}
      <AnimatePresence>
        {active && (
          <motion.div
            key="preview-player"
            className="absolute inset-0 overflow-hidden bg-black"
            initial={{ opacity: 0 }}
            animate={{ opacity: playing ? 1 : 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
          >
            {video?.kind === 'youtube' && video.videoId ? (
              <YouTubePreviewPlayer
                topicId={topicId}
                videoId={video.videoId}
                onPlaying={(isMuted) => {
                  setMuted(isMuted)
                  setPlaying(true)
                }}
                onMutedChange={setMuted}
                onDead={handleDead}
              />
            ) : video?.kind === 'video' && video.url ? (
              <NativePreviewPlayer
                topicId={topicId}
                url={video.url}
                onPlaying={(isMuted) => {
                  setMuted(isMuted)
                  setPlaying(true)
                }}
                onMutedChange={setMuted}
                onDead={() => {
                  setPlaying(false)
                  setUserPaused(false)
                  setVideo(null)
                }}
              />
            ) : null}

            {/* ── Tap-to-pause/unpause surface (user: "click/pause/unpause
                the video preview without opening the article — only the
                banner under it opens the article"). Covers the whole
                video while it is on screen (a user-pause keeps `playing`
                true, so the frozen frame + this surface stay up for the
                resume tap). Pointer events PROPAGATE on purpose: a
                swipe still dismisses the card and a hold still opens the
                long-press context app bar. Only the trailing CLICK is
                stopped — it must NEVER reach the card (that would open
                the article). The toggle itself fires at POINTERUP with
                tap-vs-swipe (> 12px drift) and tap-vs-hold (> 400ms —
                the card's long-press) detection, so scrolls, swipes and
                holds never toggle the video. */}
            {playing && (
              <div
                className="pointer-events-auto absolute inset-0 z-[1] cursor-pointer"
                style={{ touchAction: 'manipulation' }}
                aria-label={userPaused ? 'Play video preview' : 'Pause video preview'}
                onPointerDown={(e) => {
                  tapPressRef.current = {
                    x: e.clientX,
                    y: e.clientY,
                    t: Date.now(),
                  }
                }}
                onPointerUp={(e) => {
                  const p = tapPressRef.current
                  tapPressRef.current = null
                  if (!p) return
                  // A finger that drifted > 12px was a swipe/scroll —
                  // never let it toggle the video.
                  if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12)
                    return
                  // A press held past 400ms is the card's long-press
                  // (context app bar) — not a tap.
                  if (Date.now() - p.t > 400) return
                  if (userPaused) {
                    setUserPaused(false)
                    resumePreviewNow(topicId)
                  } else {
                    setUserPaused(true)
                    pausePreviewNow(topicId)
                  }
                }}
                onPointerCancel={() => {
                  // The browser took the gesture over (scroll) — no toggle.
                  tapPressRef.current = null
                }}
                onClick={(e) => {
                  // The toggle already ran at pointerup — the click must
                  // NEVER reach the card (that would open the article).
                  e.stopPropagation()
                  e.preventDefault()
                }}
              />
            )}

            {/* Play chip (bottom-left) — shown while the USER paused the
                video by tapping it: the corner swaps from the Sound
                button to a Play affordance so it reads "tap the video to
                continue" (audio is irrelevant while paused, so the sound
                button is hidden until it rolls again). pointer-events
                pass through to the tap surface right below — tapping the
                chip resumes, same as tapping anywhere on the video. */}
            {userPaused && (
              <div className="pointer-events-none absolute bottom-1.5 left-1.5 z-[2] flex items-center gap-1.5 rounded-lg bg-black/70 py-2.5 pl-3 pr-3.5 backdrop-blur-[2px]">
                <Play className="h-4 w-4 fill-current text-white/90" />
                <span className="text-[10px] font-extrabold uppercase leading-none tracking-[0.12em] text-white/95">
                  Play
                </span>
              </div>
            )}

            {/* Sound button (bottom-left) — ONLY while the preview is
                actually rolling (user: "ONLY when a video preview is
                playing only in the preview video make it show a sound
                button which i can press to turn on sound") and NOT
                user-paused. A PRESS, not a hover: the autoplay policy
                only permits sound after a user gesture on the page (user:
                "i think there is something so only where there is a press
                registered on a website it can do sound") — the tap IS that
                gesture, so turning sound on from the button reliably
                works. The toggle fires at POINTERUP (tap-vs-swipe aware —
                see soundPressRef) so it always runs inside the gesture,
                with no click-delay/click-cancel on mobile. Tapping it must
                NOT open the article: pointer-events-auto over the
                pass-through container + stopPropagation (the card's
                own click handler would also ignore it via the
                closest('a, button') guard, but we stop it earlier). The
                generous padding + touch-action: manipulation make it a
                comfortable thumb target (user: "the sound button
                doesn't work well on mobile"). */}
            {playing && !userPaused && (
              <button
                type="button"
                aria-label={muted ? 'Turn on preview sound' : 'Mute preview sound'}
                title={muted ? 'Turn on sound' : 'Mute'}
                style={{ touchAction: 'manipulation' }}
                onPointerDown={(e) => {
                  // Stop the card's drag/tap machinery from seeing this
                  // press (a swipe must never double as a sound toggle),
                  // and capture where + what the button DISPLAYED — the
                  // store's gesture recovery may flip `muted` between
                  // here and the release (see soundPressRef).
                  e.stopPropagation()
                  soundPressRef.current = {
                    x: e.clientX,
                    y: e.clientY,
                    displayedMuted: muted,
                  }
                }}
                onPointerUp={(e) => {
                  // The toggle itself — at release, inside the gesture.
                  e.stopPropagation()
                  const p = soundPressRef.current
                  soundPressRef.current = null
                  if (!p) return
                  // A finger that drifted > 12px was a swipe/scroll, not
                  // a tap — never let it flip the sound.
                  if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12)
                    return
                  // Displayed-muted → intent is ON; displayed-audible →
                  // intent is OFF.
                  setPreviewAudible(topicId, p.displayedMuted)
                }}
                onPointerCancel={() => {
                  // The browser took the gesture over (scroll) — no toggle.
                  soundPressRef.current = null
                }}
                onClick={(e) => {
                  // The toggle already ran at pointerup; the click is only
                  // suppressed so it can never reach the card (article
                  // open) — mobile browsers sometimes cancel the click,
                  // and desktop always fires it after our pointerup.
                  e.stopPropagation()
                  e.preventDefault()
                }}
                className="pointer-events-auto absolute bottom-1.5 left-1.5 z-[2] flex select-none items-center gap-1.5 rounded-lg bg-black/70 py-2.5 pl-3 pr-3.5 backdrop-blur-[2px] transition-transform duration-150 active:scale-95"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-white/90" />
                ) : (
                  <Volume1 className="h-4 w-4 text-white/90" />
                )}
                <span className="text-[10px] font-extrabold uppercase leading-none tracking-[0.12em] text-white/95">
                  Sound
                </span>
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
