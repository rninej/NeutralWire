/**
 * interest-score.ts — CLIENT-SAFE scoring copy of Interest Engine v2.
 *
 * The feed is served from the shared CDN cache, so the learned-profile
 * re-rank runs in the browser (Dec 26, 2026 CPU fix). This module has no
 * server imports; it mirrors the pure scoring code in interest-engine.ts
 * (types, term extraction, sector detection, scoreStoryDelta) so the
 * browser and server rank a story the same way.
 */

export interface InterestProfile {
  version: number
  createdAt: number
  updatedAt: number
  lastDecayAt: number
  terms: Record<string, { s: number; c: number; ts: number }>
  sectors: Record<string, number>
  categories: Record<string, number>
  topics: Record<string, { s: number; ts: number }>
  eventCount: number
}

const TERM_HALF_LIFE_DAYS = 14
const SECTOR_HALF_LIFE_DAYS = 21
const DAY_MS = 24 * 60 * 60 * 1000

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'from', 'by', 'is', 'was', 'are', 'were', 'be', 'been',
  'being', 'this', 'that', 'these', 'those', 'it', 'its', 'they', 'them',
  'their', 'there', 'here', 'we', 'us', 'our', 'you', 'your', 'he', 'she',
  'his', 'her', 'not', 'no', 'yes', 'do', 'does', 'did', 'has', 'have',
  'had', 'will', 'would', 'can', 'could', 'should', 'may', 'might', 'must',
  'about', 'after', 'before', 'between', 'during', 'through', 'over',
  'under', 'up', 'down', 'out', 'off', 'than', 'too', 'very', 'just',
  'also', 'only', 'own', 'same', 'so', 'says', 'said', 'say', 'new', 'one',
  'two', 'amid', 'news', 'report', 'why', 'how', 'what', 'who', 'when',
  'where', 'which', 'could', 'talks', 'set', 'due', 'am', 'pm', 'vs',
  'u', 's', 'uk', 'us', 'eu', 'first', 'second', 'third', 'back', 'more',
  'most', 'other', 'others', 'against', 'among', 'into', 'onto', 'per',
  'via', 'as', 'at', 'if', 'no', 'now', 'old', 'see', 'seen', 'make',
  'made', 'take', 'takes', 'took', 'get', 'gets', 'got', 'give', 'gives',
])

function stemToken(w: string): string {
  if (w.length >= 5 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) {
    return w.slice(0, -1)
  }
  return w
}

export function extractTerms(title: string, summary = ''): string[] {
  const text = `${title} ${summary}`.toLowerCase()
  const tokens = text
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && w.length <= 24 && !STOPWORDS.has(w))
    .map(stemToken)
    .filter((w) => w.length >= 3)
    .slice(0, 24)
  const out: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    out.push(tokens[i])
    if (i + 1 < tokens.length) out.push(`${tokens[i]} ${tokens[i + 1]}`)
  }
  return out
}

const SECTOR_KEYWORDS: Record<string, string[]> = {
  politics: [
    'trump', 'biden', 'starmer', 'parliament', 'congress', 'senate', 'election',
    'vote', 'voting', 'labour', 'conservative', 'tories', 'democrat', 'republican',
    'mps', 'westminster', 'policy', 'government', 'minister', 'prime minister',
    'president', 'campaign', 'poll', 'lawmaker', 'legislation', 'cabinet',
    'downing street', 'white house', 'supreme court', 'impeach', 'lawsuit',
    'farage', 'reform uk', 'snp', 'scotus',
  ],
  world: [
    'ukraine', 'russia', 'putin', 'china', 'israel', 'gaza', 'hamas', 'iran',
    'middle east', 'europe', 'nato', 'africa', 'asia', 'japan', 'india',
    'france', 'germany', 'turkey', 'north korea', 'south korea', 'refugee',
    'migrant', 'ceasefire', 'pentagon', 'nuclear', 'war', 'conflict',
  ],
  technology: [
    'ai', 'artificial intelligence', 'openai', 'chatgpt', 'anthropic', 'claude',
    'gemini', 'google', 'apple', 'microsoft', 'meta', 'facebook', 'amazon',
    'tesla', 'nvidia', 'chip', 'semiconductor', 'tiktok', 'twitter',
    'elon musk', 'zuckerberg', 'iphone', 'android', 'startup', 'crypto',
    'bitcoin', 'cyber', 'hack', 'algorithm', 'deepmind', 'quantum',
    'robotics', 'chatbot', 'llm', 'data breach',
  ],
  business: [
    'stock', 'market', 'shares', 'dow', 'nasdaq', 'ftse', 'economy',
    'economic', 'inflation', 'interest rate', 'federal reserve', 'gdp',
    'recession', 'tariff', 'trade war', 'merger', 'acquisition', 'earnings',
    'ipo', 'billion', 'layoff', 'job cut', 'oil price', 'opec', 'wall street',
    'banking', 'finance', 'bank of england',
  ],
  science: [
    'nasa', 'spacex', 'rocket', 'mars', 'moon', 'space', 'astronaut',
    'telescope', 'james webb', 'cern', 'physics', 'chemistry', 'biology',
    'genome', 'dna', 'crispr', 'researchers', 'scientists', 'discovery',
    'breakthrough', 'climate', 'carbon', 'emissions', 'glacier', 'species',
    'fossil', 'dinosaur', 'earthquake', 'volcano',
  ],
  health: [
    'covid', 'pandemic', 'vaccine', 'hospital', 'nhs', 'fda', 'medicine',
    'drug', 'pharma', 'cancer', 'disease', 'outbreak', 'virus', 'flu',
    'measles', 'mental health', 'diabetes', 'heart', 'stroke', 'surgery',
    'clinical trial', 'therapy', 'dementia', 'obesity',
  ],
  sports: [
    'premier league', 'champions league', 'world cup', 'la liga', 'serie a',
    'bundesliga', 'nba', 'nfl', 'super bowl', 'wimbledon', 'fifa', 'uefa',
    'arsenal', 'chelsea', 'liverpool', 'man city', 'man united', 'tottenham',
    'cricket', 'rugby', 'golf', 'f1', 'formula 1', 'boxing', 'ufc',
    'olympics', 'football', 'tennis', 'transfer',
  ],
  entertainment: [
    'movie', 'film', 'oscar', 'emmy', 'grammy', 'netflix', 'disney', 'hbo',
    'spotify', 'taylor swift', 'concert', 'album', 'celebrity', 'actor',
    'actress', 'director', 'marvel', 'star wars', 'youtube', 'gaming',
    'playstation', 'xbox', 'nintendo', 'reality tv',
  ],
}

export function detectSectorsForTitle(title: string, summary = ''): string[] {
  const text = ` ${title} ${summary} `.toLowerCase()
  const matched = new Set<string>()
  for (const [sector, kws] of Object.entries(SECTOR_KEYWORDS)) {
    for (const kw of kws) {
      if (text.includes(kw.length <= 3 ? ` ${kw} ` : kw)) {
        matched.add(sector)
        break
      }
    }
  }
  if (matched.size === 0) matched.add('world')
  return Array.from(matched)
}

function decayFactor(lastSeen: number, halfLifeDays: number, now: number): number {
  const days = Math.max(0, (now - lastSeen) / DAY_MS)
  return Math.pow(0.5, days / halfLifeDays)
}

export interface StoryInterestScore {
  score: number
  matchedTerms: string[]
}

export function scoreStoryDelta(
  story: { title: string; summary?: string; coverage: number; latestSeen: number; topicId: string },
  profile: InterestProfile | null,
  now = Date.now(),
): StoryInterestScore {
  if (!profile || profile.eventCount < 3) return { score: 0, matchedTerms: [] }

  const terms = extractTerms(story.title, story.summary || '')
  const matched: Array<{ term: string; s: number }> = []
  let termSum = 0
  for (const term of terms) {
    const v = profile.terms[term]
    if (!v) continue
    const effective = v.s * decayFactor(v.ts, TERM_HALF_LIFE_DAYS, now)
    if (Math.abs(effective) < 0.1) continue
    termSum += effective
    matched.push({ term, s: effective })
  }
  const termScore = Math.max(-45, Math.min(45, termSum))

  let sectorScore = 0
  for (const sector of detectSectorsForTitle(story.title, story.summary || '')) {
    sectorScore += (profile.sectors[sector] || 0) * 0.35
  }
  sectorScore = Math.max(-20, Math.min(20, sectorScore))

  const topicAff = profile.topics[story.topicId]
  const topicScore = topicAff
    ? Math.max(-15, Math.min(15, topicAff.s * decayFactor(topicAff.ts, SECTOR_HALF_LIFE_DAYS, now) * 0.6))
    : 0

  const score = Math.round(termScore + sectorScore + topicScore)
  matched.sort((a, b) => Math.abs(b.s) - Math.abs(a.s))
  return { score, matchedTerms: matched.slice(0, 5).map((m) => m.term) }
}
