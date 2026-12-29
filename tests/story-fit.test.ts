/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test'
import { checkHeadlineFit, filterArticlesByFit } from '../src/lib/story-fit.mjs'
import { dedupeTopic } from '../src/lib/topic-dedupe'

// Real pairs taken from the live NeutralWire snapshot (2026-12-29).
// Bad pairs must be rejected: the headlines are about different events.
const BAD_PAIRS: Array<[string, string, string]> = [
  [
    'Kenyan doomsday cult leader given life sentence for murdering 191 people',
    'Hong Kong Activist Joshua Wong Sentenced To 10 More Years In Prison',
    'HuffPost',
  ],
  [
    'Nepal FM speaks to Al Jazeera on devastating floods',
    "Death Toll Rises To 38 From Russia's Deadliest Attack On Ukraine This Year",
    'HuffPost',
  ],
  [
    "Nvidia scandal fallout widens as Trump's treasury secretary blames cabinet colleague",
    "Joe Biden Reveals What's So 'Disturbing' About Donald Trump's White House Makeover",
    'HuffPost',
  ],
  [
    "Wars, Trump's declining power and Europe's discontent: The world in 2026",
    "CIA Chief Swears He'll 'Destroy' Fellow Trump Official — TWICE — In Mar-A-Lago Clash: Report",
    'HuffPost',
  ],
  [
    'Sanders, Wyden press insurers on Trump ACA coverage terminations',
    'Fox News’ Midterm Forecast Brings More Bad News For Donald Trump',
    'HuffPost',
  ],
  [
    'Swans players to return to the club for first time since suspension',
    'Gaza Students Return To In-Person Schooling For First Time In Three Years',
    'HuffPost',
  ],
  [
    'US and China agree to extend trade truce by six months',
    'Trump Administration Pulls the Visas of Several Guatemalan Politicians',
    'The New York Times',
  ],
  [
    'Kenyan doomsday cult leader given life sentence for murdering 191 people',
    'Tanzania opposition leader Lissu sentenced to 4 years for incitement, acquitted of treason',
    'The Washington Times',
  ],
  [
    "Order to restrict Ukraine's Starshield defence system came from White House, officials say",
    "Trump has ‘great dinner’ and tours White House ballroom with ‘smart people’ Bill Maher and Stephen A. Smith",
    'New York Post',
  ],
]

// Good pairs must be accepted: the headlines are about the same event.
const GOOD_PAIRS: Array<[string, string, string]> = [
  [
    'Russian attacks kill 12 in Ukraine as European nations report airspace breaches',
    'Russian Attacks Kill 12 In Ukraine As European Nations Report Drone Incursions, Crashes',
    'HuffPost',
  ],
  [
    'Norway and Finland leaders hold rare call with Putin',
    'Leaders Of Norway, Finland Hold Rare Call With Vladimir Putin',
    'HuffPost',
  ],
  [
    'Finland says unmanned object shot down after crossing eastern border with Russia',
    'Finland Shoots Down Suspected Drone Or Missile In Latest Security Scare',
    'HuffPost',
  ],
  [
    'US and China agree to extend trade truce by six months',
    'US and China extend trade truce by 6 months, Trump administration says',
    'Al Jazeera',
  ],
  [
    "Trump gave himself 2 weeks to decide Cuba’s fate — and Republicans are split on whether to strike and ‘finish the job’",
    "MTG Hits Trump With 'Some Serious Questions' On Cuba: 'What Happened To America First?'",
    'HuffPost',
  ],
  [
    "Trump blames Spain for migrant chaos despite return of tens of thousands to Morocco",
    "Spain's PM blames traffickers after 60,000 migrants reach Ceuta from Morocco",
    'BBC News',
  ],
  [
    'Spain sending troops as thousands enter enclave of Ceuta from Morocco',
    'Spain Deploys Military After 49,000 Breach Border And At Least 19 Die',
    'HuffPost',
  ],
  [
    "Order to restrict Ukraine's Starshield defence system came from White House, officials say",
    'Order To Limit Starshield For Ukraine Came From Inside White House, Sources Say',
    'HuffPost',
  ],
  [
    'Kenyan doomsday cult leader given life sentence for murdering 191 people',
    'Kenyan doomsday cult leader jailed for 200 years for murdering 191 followers',
    'South China Morning Post',
  ],
]

describe('checkHeadlineFit on real snapshot pairs', () => {
  for (const [storyTitle, headline, source] of BAD_PAIRS) {
    test(`rejects ${source}: ${headline.slice(0, 60)}`, () => {
      const fit = checkHeadlineFit(storyTitle, headline)
      expect(fit.ok).toBe(false)
      expect(['number_mismatch', 'weak_token_overlap', 'no_shared_specific_token']).toContain(fit.reason)
    })
  }

  for (const [storyTitle, headline, source] of GOOD_PAIRS) {
    test(`accepts ${source}: ${headline.slice(0, 60)}`, () => {
      const fit = checkHeadlineFit(storyTitle, headline)
      expect(fit.ok).toBe(true)
    })
  }
})

describe('filterArticlesByFit', () => {
  test('keeps same-event headlines and drops the HuffPost mismatch in a real story', () => {
    const title = 'Kenyan doomsday cult leader given life sentence for murdering 191 people'
    const articles = [
      { sourceName: 'BBC News', title, leaning: 'center', link: 'https://bbc.example/1' },
      {
        sourceName: 'South China Morning Post',
        title: 'Kenyan doomsday cult leader jailed for 200 years for murdering 191 followers',
        leaning: 'center',
        link: 'https://scmp.example/2',
      },
      {
        sourceName: 'HuffPost',
        title: 'Hong Kong Activist Joshua Wong Sentenced To 10 More Years In Prison',
        leaning: 'left',
        link: 'https://huffpost.example/3',
      },
    ]
    const result = filterArticlesByFit(title, articles)
    expect(result.articles.map((a: { sourceName: string }) => a.sourceName)).toEqual([
      'BBC News',
      'South China Morning Post',
    ])
    expect(result.rejected).toHaveLength(1)
    expect(result.rejected[0].article.sourceName).toBe('HuffPost')
    expect(result.rejected[0].fit.ok).toBe(false)
    expect(result.rejected[0].reason).toBe('number_mismatch')
  })

  test('keeps a same-event HuffPost headline through a connected kept outlet', () => {
    const title = 'Trump blames Spain for migrant chaos despite return of tens of thousands to Morocco'
    const articles = [
      {
        sourceName: 'The New York Times',
        title: 'Spain’s Leader Rushes to Ceuta After Thousands of Migrants Burst Across Border',
        leaning: 'center',
      },
      {
        sourceName: 'HuffPost',
        title: '60,000 Cross Into Spanish Territory Of Ceuta And At Least 34 Die After Border Breach',
        leaning: 'left',
      },
    ]
    const result = filterArticlesByFit(title, articles)
    expect(result.rejected).toHaveLength(0)
    expect(result.articles).toHaveLength(2)
  })

  test('dedupeTopic (shared read/build path) drops a real mismatched headline and fixes counts', () => {
    const topic = {
      topicId: 'a1958jg7',
      title: 'Kenyan doomsday cult leader given life sentence for murdering 191 people',
      summary: '',
      imageUrl: null,
      coverage: 3,
      leanLeft: 1,
      leanCenter: 2,
      leanRight: 0,
      firstSeen: 1,
      latestSeen: 2,
      localCoverage: 0,
      articles: [
        {
          sourceId: 'bbc',
          sourceName: 'BBC News',
          title: 'Kenyan doomsday cult leader given life sentence for murdering 191 people',
          link: 'https://bbc.example/kenya',
          leaning: 'center' as const,
          iso: 1,
        },
        {
          sourceId: 'scmp',
          sourceName: 'South China Morning Post',
          title: 'Kenyan doomsday cult leader jailed for 200 years for murdering 191 followers',
          link: 'https://scmp.example/kenya',
          leaning: 'center' as const,
          iso: 2,
        },
        {
          sourceId: 'huffpost',
          sourceName: 'HuffPost',
          title: 'Hong Kong Activist Joshua Wong Sentenced To 10 More Years In Prison',
          link: 'https://huffpost.example/hongkong',
          leaning: 'left' as const,
          iso: 2,
        },
      ],
    }
    const out = dedupeTopic(topic as unknown as Parameters<typeof dedupeTopic>[0])
    expect(out.articles.map((a) => a.sourceName)).toEqual(['BBC News', 'South China Morning Post'])
    expect(out.coverage).toBe(2)
    expect(out.leanLeft).toBe(0)
    expect(out.leanCenter).toBe(2)
  })

  test('rejects a transitive weak match such as the NYT Guatemala visas item in the trade truce story', () => {
    const title = 'US and China agree to extend trade truce by six months'
    const articles = [
      { sourceName: 'BBC News', title, leaning: 'center' },
      {
        sourceName: 'The Hindu',
        title: 'Trump administration says the U.S. and China have agreed to extend their trade truce for 6 months',
        leaning: 'center',
      },
      {
        sourceName: 'The New York Times',
        title: 'Trump Administration Pulls the Visas of Several Guatemalan Politicians',
        leaning: 'center',
      },
    ]
    const result = filterArticlesByFit(title, articles)
    expect(result.articles.map((a: { sourceName: string }) => a.sourceName)).toEqual([
      'BBC News',
      'The Hindu',
    ])
    expect(result.rejected.map((r: { article: { sourceName: string } }) => r.article.sourceName)).toEqual([
      'The New York Times',
    ])
  })

  test('always keeps the title-bearing article and does not drop an outlet card', () => {
    const title = 'Spain sending troops as thousands enter enclave of Ceuta from Morocco'
    const articles = [
      { sourceName: 'BBC News', title, leaning: 'center' },
      {
        sourceName: 'HuffPost',
        title: 'Spain Deploys Military After 49,000 Breach Border And At Least 19 Die',
        leaning: 'left',
      },
      {
        sourceName: 'New York Post',
        title: "Trump has ‘great dinner’ and tours White House ballroom with ‘smart people’",
        leaning: 'right',
      },
    ]
    const result = filterArticlesByFit(title, articles)
    expect(result.articles.map((a: { sourceName: string }) => a.sourceName)).toEqual(['BBC News', 'HuffPost'])
    expect(result.rejected.map((r: { article: { sourceName: string } }) => r.article.sourceName)).toEqual([
      'New York Post',
    ])
  })
})
