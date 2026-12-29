/**
 * plural.mjs — tiny count label helper shared by app code and Node scripts.
 * "1 outlet" / "2 outlets"; an optional irregular plural can be passed.
 */
export function plural(count, singular, pluralWord = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralWord}`
}
