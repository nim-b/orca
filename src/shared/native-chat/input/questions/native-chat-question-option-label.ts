// Agents mark their suggestion inline ("Tabs (Recommended)"); the card shows it as a pill instead.
// They write it in the user's language, so each one's usual wording counts.
const RECOMMENDED_WORDS = [
  'recommended',
  'پیشنهادی',
  'پیشنهاد[\\s\u200c]?می[\\s\u200c]?شود',
  'توصیه[\\s\u200c]?شده',
  'توصیه[\\s\u200c]?می[\\s\u200c]?شود',
  'موصى به',
  'مستحسن',
  'מומלץ',
  'empfohlen',
  'recommandée?',
  'recomendad[oa]',
  'рекомендуется',
  'рекомендовано',
  'önerilen',
  'önerilir',
  '推荐',
  '推薦',
  '推奨',
  'おすすめ',
  '추천',
  '권장'
]
const RECOMMENDED_SUFFIX = new RegExp(`\\s*[(（](?:${RECOMMENDED_WORDS.join('|')})[)）]\\s*$`, 'iu')

/** The label to show and whether it carried a trailing "(Recommended)"; the answer keeps the full label. */
export function nativeChatQuestionOptionLabel(label: string): {
  shown: string
  recommended: boolean
} {
  const shown = label.replace(RECOMMENDED_SUFFIX, '')
  return shown.length > 0 && shown !== label
    ? { shown, recommended: true }
    : { shown: label, recommended: false }
}
