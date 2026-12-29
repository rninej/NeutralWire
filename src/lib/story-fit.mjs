/**
 * story-fit.mjs — decide whether a headline is about the same event as a
 * story title.
 *
 * WHY THIS EXISTS (Dec 2026 wrong-pairing audit):
 *  The title clusterers used token overlap and a "shared significant
 *  keyword" gate. Common political words (trump/white/house) and common
 *  crime/court words (sentenced/prison/years) passed that gate, so real
 *  headlines such as "Joe Biden Reveals ... White House Makeover" joined
 *  the Nvidia/Trump treasury story, and "Hong Kong Activist Joshua Wong
 *  Sentenced To 10 More Years" joined the Kenyan cult story.
 *
 * WHAT THE FIT CHECK DOES:
 *  1. Token overlap: stemmed, stopword-filtered, with demonym aliases
 *     (Spanish -> Spain, Kenyan -> Kenya) and a few common news synonyms
 *     (shot -> shoot, sends -> deploy, troops -> military).
 *  2. Entity matching: known place/organisation/person names and short
 *     all-caps acronyms (US, UK, EU, UN). Common political names
 *     (Trump, White House, Congress) count only as weak entities.
 *  3. Number matching: digits and small number words (six -> 6,
 *     60,000 -> 60000). Different numbers on both sides reject the pair
 *     unless two real entities and strong overall similarity still agree.
 *
 *  The thresholds below were checked against the live 2,000-story
 *  snapshot: they reject unrelated Trump/White House, Kenya/Hong Kong,
 *  Nepal/Ukraine and sports/Gaza pairs while keeping the same-event
 *  trade-truce, Ukraine, Finland, Cuba and Ceuta headlines.
 *
 * Deliberately dependency-free: used by both TypeScript code and Node
 * export scripts.
 */

const STOP_WORDS = new Set(
  (
    'a an the and or but if then else for of to in on at by with from as is are was were be been being ' +
    'this that these those it its they them their there here we us our you your he she his her my me ' +
    'not no yes do does did done have has had will would can could should may might must shall about ' +
    'after before between during through over under up down out off again more most some such only own ' +
    'same so than too very just also new one two three said says say saying news report reports reported ' +
    'amid amidst while because since until without within against above below into onto upon who what ' +
    'when where why how which whom whose whether either neither both each other another via am pm gmt utc'
  ).split(' '),
)

const GENERIC_WORDS = new Set(
  (
    'first second third final last next time times year years month months week weeks day days hour hours ' +
    'today tonight tomorrow yesterday morning evening night latest live update updates full major minor ' +
    'record world top best worst big biggest large largest huge high low good bad great early late long ' +
    'short back home open close free new old young set eye eyes plan plans deal talks win wins won beat ' +
    'beats clash war warns urges vows says tells calls face faces rise rises fall falls grow grows human ' +
    'people man woman history future past north south east west away ahead behind again'
  ).split(' '),
)

// Generic news verbs/nouns that re-headlines swap freely. They must not
// count as the "content" evidence that two headlines cover the same event.
const EXTRA_GENERIC = new Set(
  (
    'sentence sentenced sentences prison jailed jail court judge charged trial convicted convict acquit ' +
    'acquitted least despite announce announces announcement video watch photos photo exclusive opinion ' +
    'analysis breaking global international national country city government official officials minister ' +
    'pm mp senator senator congressman congresswoman republican democrat democrats republicans party ' +
    'election elections poll polls vote votes voting campaign lose loses lost victory concede concedes ' +
    'conceding arrive arrives arrived cross crosses crossed enter enters entered entering kill kills ' +
    'killed killing death deaths die dies died dead injure injured wound wounded attack attacks attacked ' +
    'strike strikes struck hit hits clash clashes fighting fight fire fires fired launch launches ' +
    'launched warn warns warned warning urge urges urged vow vows vowed call calls called tell tells told ' +
    'blame blames blamed claim claims claimed seek seeks sought press presses pressed target targets ' +
    'targeted show shows showed pollster project projects forecast predicts predict expected expect ' +
    'expects make makes made take takes took give gives gave get gets got come comes came go goes went ' +
    'keep keeps kept continue continues continued begin begins began start starts started end ends ended ' +
    'use uses used try tries tried ask asks asked want wants wanted need needs needed include includes ' +
    'included including according crackdown crackdowns coverage terminations termination'
  ).split(' '),
)

// Common political/person words. They can support a fit, but never prove
// one on their own (the old "Trump/White House" false-merge bug).
const WEAK_ENTITY_WORDS = new Set(
  (
    'trump biden harris putin zelensky zelenskyy netanyahu musk xi starmer modi lula bolsonaro merz ' +
    'vance obama sanders wyden melania pope leo congress senate white house republican democrat ' +
    'democrats republicans president minister leader leaders government official officials party'
  ).split(' '),
)

const PLACES = new Set(
  (
    'africa afghanistan albania algeria america argentina armenia asia australia austria azerbaijan ' +
    'bangladesh belarus belgium bolivia bosnia brazil britain bulgaria burkina cambodia cameroon canada ' +
    'ceuta chile china colombia congo croatia cuba czechia denmark drc ecuador egypt england eritrea ' +
    'estonia ethiopia europe finland france gaza georgia germany ghana greece guatemala hong kong hungary ' +
    'iceland india indonesia iran iraq ireland israel italy ivory japan jordan kazakhstan kenya korea ' +
    'kosovo kuwait kyrgyzstan laos latvia lebanon libya lithuania london madrid malaysia mali mexico ' +
    'moldova mongolia morocco mozambique myanmar nepal netherlands new zealand nicaragua niger nigeria ' +
    'norway oman pakistan palestine peru philippines poland portugal qatar romania russia rwanda saudi ' +
    'scotland senegal serbia singapore slovakia slovenia somalia south sudan spain sri lanka sudan ' +
    'sweden switzerland syria taiwan tajikistan tanzania thailand togo tunisia turkey uganda ukraine ' +
    'uae uk usa venezuela vietnam wales yemen zambia zimbabwe bali beijing berlin brussels california ' +
    'chicago delhi dubai geneva hanoi havana tehran tokyo kyiv los angeles moscow new york paris rome ' +
    'seoul shanghai sydney washington'
  ).split(' '),
)

const ORGS = new Set(
  (
    'nato eu un usa uk fbi cia irs who unicef unesco imf wto nvidia microsoft google apple tesla ' +
    'spacex starlink tiktok fifa uefa openai amazon meta facebook twitter youtube netflix samsung ' +
    'huawei byd tsmc intel qualcomm boeing airbus lockheed raytheon pfizer moderna astrazeneca shell ' +
    'bp aramco opec hsbc barclays'
  ).split(' '),
)

const PEOPLE = new Set(
  (
    'trump biden harris putin zelensky zelenskyy netanyahu musk starmer modi lula bolsonaro merz vance ' +
    'obama sanders wyden melania pope leo machado wong joshua khamenei erdogan macron scholz meloni ' +
    'milei maduro orban duterte hasina xi jinping bibi vucic lissu ruto mackenzie brand'
  ).split(' '),
)

const ENTITY_WORDS = new Set([...PLACES, ...ORGS, ...PEOPLE])

const IRREGULAR = {
  shot: 'shoot',
  shoots: 'shoot',
  shooting: 'shoot',
  struck: 'strike',
  strikes: 'strike',
  striking: 'strike',
  won: 'win',
  wins: 'win',
  winning: 'win',
  killed: 'kill',
  killing: 'kill',
  kills: 'kill',
  died: 'die',
  dies: 'die',
  dying: 'die',
  attacked: 'attack',
  attacks: 'attack',
  warned: 'warn',
  warns: 'warn',
  urged: 'urge',
  urges: 'urge',
  voted: 'vote',
  votes: 'vote',
  voting: 'vote',
  elected: 'elect',
  election: 'elect',
  elections: 'elect',
  polls: 'poll',
  polled: 'poll',
  sentenced: 'sentence',
  sentences: 'sentence',
  sentencing: 'sentence',
  jailed: 'jail',
  jails: 'jail',
  returned: 'return',
  returns: 'return',
  returning: 'return',
  entered: 'enter',
  enters: 'enter',
  entering: 'enter',
  crossed: 'cross',
  crosses: 'cross',
  crossing: 'cross',
  deployed: 'deploy',
  deploys: 'deploy',
  deploying: 'deploy',
  deployment: 'deploy',
  send: 'deploy',
  sends: 'deploy',
  sending: 'deploy',
  sent: 'deploy',
  troop: 'military',
  troops: 'military',
  army: 'military',
  soldier: 'military',
  soldiers: 'military',
  migrants: 'migrant',
  protests: 'protest',
  protested: 'protest',
  protesters: 'protester',
  countries: 'country',
  children: 'child',
  women: 'woman',
  men: 'man',
  leaders: 'leader',
  officials: 'official',
  talks: 'talk',
  deals: 'deal',
  prices: 'price',
  markets: 'market',
  rates: 'rate',
  deaths: 'death',
  injuries: 'injury',
  wounded: 'wound',
  injured: 'injure',
  refugees: 'refugee',
  missiles: 'missile',
  drones: 'drone',
  sanctions: 'sanction',
  tariffs: 'tariff',
  jobs: 'job',
  wages: 'wage',
  taxes: 'tax',
  borders: 'border',
  students: 'student',
  schools: 'school',
  hospitals: 'hospital',
  flights: 'flight',
  airports: 'airport',
  planes: 'plane',
  ships: 'ship',
  boats: 'boat',
  firefighters: 'firefighter',
}

const DEMONYMS = {
  spanish: 'spain',
  british: 'britain',
  russian: 'russia',
  ukrainian: 'ukraine',
  iranian: 'iran',
  iraqi: 'iraq',
  israeli: 'israel',
  palestinian: 'palestine',
  syrian: 'syria',
  lebanese: 'lebanon',
  egyptian: 'egypt',
  german: 'germany',
  french: 'france',
  italian: 'italy',
  european: 'europe',
  american: 'america',
  chinese: 'china',
  japanese: 'japan',
  indian: 'india',
  pakistani: 'pakistan',
  afghan: 'afghanistan',
  kenyan: 'kenya',
  venezuelan: 'venezuela',
  colombian: 'colombia',
  mexican: 'mexico',
  canadian: 'canada',
  australian: 'australia',
  turkish: 'turkey',
  polish: 'poland',
  dutch: 'netherlands',
  swiss: 'switzerland',
  swedish: 'sweden',
  norwegian: 'norway',
  finnish: 'finland',
  danish: 'denmark',
  irish: 'ireland',
  scottish: 'scotland',
  welsh: 'wales',
  nigerian: 'nigeria',
  korean: 'korea',
  taiwanese: 'taiwan',
  thai: 'thailand',
  vietnamese: 'vietnam',
  indonesian: 'indonesia',
  malaysian: 'malaysia',
  singaporean: 'singapore',
  filipino: 'philippines',
  brazilian: 'brazil',
  argentinian: 'argentina',
  chilean: 'chile',
  peruvian: 'peru',
  cuban: 'cuba',
  somali: 'somalia',
  sudanese: 'sudan',
  ethiopian: 'ethiopia',
  ghanaian: 'ghana',
  moroccan: 'morocco',
  algerian: 'algeria',
  tunisian: 'tunisia',
  libyan: 'libya',
  yemeni: 'yemen',
  jordanian: 'jordan',
  qatari: 'qatar',
  kuwaiti: 'kuwait',
  bangladeshi: 'bangladesh',
  nepali: 'nepal',
  burmese: 'myanmar',
  cambodian: 'cambodia',
  laotian: 'laos',
  mongolian: 'mongolia',
  georgian: 'georgia',
  armenian: 'armenia',
  azerbaijani: 'azerbaijan',
  belarusian: 'belarus',
  moldovan: 'moldova',
  romanian: 'romania',
  bulgarian: 'bulgaria',
  serbian: 'serbia',
  croatian: 'croatia',
  bosnian: 'bosnia',
  albanian: 'albania',
  greek: 'greece',
  czech: 'czechia',
  slovak: 'slovakia',
  hungarian: 'hungary',
  austrian: 'austria',
  belgian: 'belgium',
  portuguese: 'portugal',
  icelandic: 'iceland',
}

const NUMBER_WORDS = {
  zero: '0',
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  thirteen: '13',
  fourteen: '14',
  fifteen: '15',
  sixteen: '16',
  seventeen: '17',
  eighteen: '18',
  nineteen: '19',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  sixty: '60',
  seventy: '70',
  eighty: '80',
  ninety: '90',
}

function preprocess(raw) {
  let s = raw || ''
  s = s.replace(
    /\b(?:doesn|don|didn|isn|wasn|weren|aren|can|won|wouldn|couldn|shouldn|hasn|haven|hadn)['’]t\b/gi,
    ' not ',
  )
  s = s.replace(/\bU\.S\.A\.?/gi, 'USA ')
  s = s.replace(/\bU\.S\./gi, 'USA ')
  s = s.replace(/\bU\.K\./gi, ' UK ')
  s = s.replace(/\bE\.U\./gi, ' EU ')
  s = s.replace(/\bU\.N\./gi, ' UN ')
  s = s.replace(/\bUS\b/g, 'USA')
  return s
}

function stem(w) {
  if (IRREGULAR[w]) return IRREGULAR[w]
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y'
  if (w.length > 4 && w.endsWith('ing')) return w.slice(0, -3)
  if (w.length > 3 && w.endsWith('ed')) return w.slice(0, -2)
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('is')) {
    return w.slice(0, -1)
  }
  return w
}

/** Normalize a title for exact-title comparison. */
export function normalizeTitleKey(title) {
  return preprocess(title).toLowerCase().replace(/[^a-z0-9]+/g, '')
}

/** Extract tokens, numeric facts and named entities from a headline. */
export function analyzeHeadline(rawTitle) {
  const raw = preprocess(rawTitle)
  const words = raw.toLowerCase().replace(/’/g, "'").match(/[a-z0-9]+(?:'[a-z]+)?/g) || []
  const tokens = new Set()
  const numbers = new Set()

  for (const word of words) {
    let w = word.split("'")[0]
    if (!w) continue
    if (/^\d+$/.test(w)) {
      numbers.add(String(parseInt(w, 10)))
      continue
    }
    if (NUMBER_WORDS[w]) {
      numbers.add(NUMBER_WORDS[w])
      continue
    }
    if (w.length < 2 || STOP_WORDS.has(w)) continue
    w = stem(w)
    w = DEMONYMS[w] || w
    if (STOP_WORDS.has(w) || GENERIC_WORDS.has(w)) continue
    tokens.add(w)
  }

  for (const match of raw.match(/\d[\d,]*(?:\.\d+)?%?/g) || []) {
    let n = match.replace(/[,%]/g, '')
    if (n.includes('.')) n = n.replace(/0+$/, '').replace(/\.$/, '')
    if (n) numbers.add(n)
  }

  const entities = new Set()
  for (const w of tokens) {
    if (ENTITY_WORDS.has(w)) entities.add(w)
  }
  // Short all-caps acronyms (NATO, BBC, IMF) are entities even when they
  // are not in the curated vocabulary.
  const rawWords = raw.replace(/[^A-Za-z0-9\s&'-]/g, ' ').split(/\s+/).filter(Boolean)
  for (const w of rawWords) {
    const clean = w.replace(/[^A-Za-z0-9]/g, '')
    if (clean.length >= 2 && clean.length <= 5 && clean === clean.toUpperCase() && /[A-Z]/.test(clean)) {
      const t = DEMONYMS[stem(clean.toLowerCase())] || stem(clean.toLowerCase())
      if (t && !STOP_WORDS.has(t) && !GENERIC_WORDS.has(t)) entities.add(t)
    }
  }

  return { tokens, numbers, entities }
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0
  let inter = 0
  for (const t of a) if (b.has(t)) inter++
  const union = a.size + b.size - inter
  return union ? inter / union : 0
}

/**
 * Check whether `headline` fits the event described by `topicTitle`.
 * Returns { ok, reason, jaccard, ... } — reason is stable and logged in
 * the build report.
 */
export function checkHeadlineFit(topicTitle, headline) {
  const topicTitleStr = String(topicTitle || '')
  const headlineStr = String(headline || '')
  const a = analyzeHeadline(topicTitleStr)
  const b = analyzeHeadline(headlineStr)
  const sharedTokens = new Set()
  for (const t of a.tokens) if (b.tokens.has(t)) sharedTokens.add(t)

  const content = new Set()
  const weak = new Set()
  for (const t of sharedTokens) {
    if (WEAK_ENTITY_WORDS.has(t)) weak.add(t)
    else if (!STOP_WORDS.has(t) && !GENERIC_WORDS.has(t) && !EXTRA_GENERIC.has(t)) content.add(t)
  }

  const sharedEntities = new Set()
  const sharedWeakEntities = new Set()
  for (const t of a.entities) {
    if (!b.entities.has(t)) continue
    if (WEAK_ENTITY_WORDS.has(t)) sharedWeakEntities.add(t)
    else sharedEntities.add(t)
  }

  const sharedNumbers = new Set()
  for (const n of a.numbers) if (b.numbers.has(n)) sharedNumbers.add(n)
  const numberConflict = a.numbers.size > 0 && b.numbers.size > 0 && sharedNumbers.size === 0
  const jac = Math.round(jaccard(a.tokens, b.tokens) * 1000) / 1000

  const info = {
    jaccard: jac,
    sharedContent: [...content].sort(),
    sharedWeak: [...weak].sort(),
    sharedEntities: [...sharedEntities].sort(),
    sharedWeakEntities: [...sharedWeakEntities].sort(),
    sharedNumbers: [...sharedNumbers].sort(),
    numberConflict,
  }

  if (normalizeTitleKey(topicTitleStr) === normalizeTitleKey(headlineStr)) {
    return { ok: true, reason: 'exact_title', ...info }
  }

  // Different numbers on both sides are a strong signal of a different
  // event unless two real entities and overall title similarity agree
  // (for example a later casualty count in the same war story).
  if (numberConflict && !(sharedEntities.size >= 2 && jac >= 0.25)) {
    return { ok: false, reason: 'number_mismatch', ...info }
  }
  if (sharedEntities.size >= 2) {
    return { ok: true, reason: 'shared_entities', ...info }
  }
  if (sharedEntities.size === 1) {
    if (sharedNumbers.size > 0) return { ok: true, reason: 'entity_and_number', ...info }
    if (sharedWeakEntities.size > 0) return { ok: true, reason: 'entity_and_common_name', ...info }
    if (content.size >= 2) return { ok: true, reason: 'entity_and_token_overlap', ...info }
    if (jac >= 0.15) return { ok: true, reason: 'entity_high_similarity', ...info }
    return { ok: false, reason: 'weak_token_overlap', ...info }
  }
  if (sharedNumbers.size > 0 && content.size >= 1) {
    return { ok: true, reason: 'number_and_token_overlap', ...info }
  }
  if (content.size >= 2 && jac >= 0.15) {
    return { ok: true, reason: 'token_overlap', ...info }
  }
  if (content.size >= 1 && jac >= 0.12) {
    return { ok: true, reason: 'token_similarity', ...info }
  }
  if (sharedWeakEntities.size >= 2 && jac >= 0.35) {
    return { ok: true, reason: 'common_entity_similarity', ...info }
  }
  return {
    ok: false,
    reason: content.size > 0 || weak.size > 0 ? 'weak_token_overlap' : 'no_shared_specific_token',
    ...info,
  }
}

function scoreFit(fit) {
  return (
    (fit.ok ? 1 : 0) * 1000 +
    (fit.sharedEntities?.length || 0) * 100 +
    (fit.sharedContent?.length || 0) * 10 +
    (fit.jaccard || 0)
  )
}

/**
 * Filter a topic's articles against its headline.
 *
 * The headline-bearing article (exact title, or best fit when the title
 * was shortened) is the anchor and is always kept. Every other headline
 * must fit the topic title OR one already-kept article in the same story;
 * this keeps reworded same-event coverage (for example "Spain sends
 * troops" / "Spain deploys military") without letting an unrelated
 * headline ride a weak shared word into the story.
 *
 * Returns { articles, rejected } where rejected rows carry the headline,
 * source, reason and matching diagnostics for the build report.
 */
export function filterArticlesByFit(topicTitle, articles) {
  const list = Array.isArray(articles) ? articles.filter(Boolean) : []
  if (list.length <= 1) return { articles: list, rejected: [] }

  const title = String(topicTitle || '')
  if (!title.trim()) return { articles: list, rejected: [] }
  const titleKey = normalizeTitleKey(title)
  let anchor = list.find((a) => normalizeTitleKey(a.title || '') === titleKey)
  if (!anchor) {
    let best = list[0]
    let bestScore = -1
    for (const a of list) {
      const score = scoreFit(checkHeadlineFit(title, a.title || ''))
      if (score > bestScore) {
        bestScore = score
        best = a
      }
    }
    anchor = best
  }

  const selected = new Set([anchor])
  const keptTitles = [anchor.title || '']
  const keptFits = new Map()

  let changed = true
  while (changed) {
    changed = false
    for (const article of list) {
      if (selected.has(article)) continue
      const articleTitle = article.title || ''
      let fit = checkHeadlineFit(title, articleTitle)
      let matchedAgainst = 'topic_title'
      if (!fit.ok) {
        for (const keptTitle of keptTitles) {
          const memberFit = checkHeadlineFit(keptTitle, articleTitle)
          // A transitive match must rest on real evidence (named entity,
          // number, 2+ specific content words or exact title), not one
          // generic word like "administration" with low Jaccard. Otherwise
          // an unrelated headline can ride a kept headline into the story
          // (for example the NYT Guatemala visas item in the US-China
          // trade truce story).
          const strongMemberMatch =
            memberFit.reason === 'exact_title' ||
            memberFit.sharedEntities.length > 0 ||
            memberFit.sharedNumbers.length > 0 ||
            memberFit.sharedContent.length >= 2
          if (memberFit.ok && strongMemberMatch) {
            fit = memberFit
            matchedAgainst = 'story_member'
            break
          }
        }
      }
      if (fit.ok) {
        selected.add(article)
        keptTitles.push(articleTitle)
        keptFits.set(article, { fit, matchedAgainst })
        changed = true
      }
    }
  }

  const kept = []
  const rejected = []
  for (const article of list) {
    if (selected.has(article)) {
      kept.push(article)
    } else {
      const fit = checkHeadlineFit(title, article.title || '')
      rejected.push({
        article,
        reason: fit.reason,
        fit,
      })
    }
  }
  return { articles: kept, rejected }
}

/** Reason descriptions for the build report. */
export const FIT_THRESHOLDS = {
  minimumTokenSimilarity: 0.12,
  tokenOverlapSimilarity: 0.15,
  entityHighSimilarity: 0.15,
  numberConflictException: { sharedEntities: 2, jaccard: 0.25 },
  numberWords: 'zero..ninety mapped to digits',
}
