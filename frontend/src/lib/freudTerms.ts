// Вопрос на русском, казахском или английском → английские термины для поиска
// по корпусу Фрейда (английские переводы). Основа слова → термин.
const STEMS: [string, string][] = [
  ["сновид", "dream"], ["снов", "dream"], ["снит", "dream"], ["приснил", "dream"],
  ["бессознат", "unconscious"], ["бейсана", "unconscious"],
  ["сознан", "conscious"], ["подсознан", "unconscious"],
  ["вытесн", "repression"], ["подавл", "repression"],
  ["перенос", "transference"], ["трансфер", "transference"],
  ["сопротивл", "resistance"], ["қарсыл", "resistance"],
  ["защит", "defense"], ["истер", "hysteria"], ["невроз", "neurosis"], ["невротич", "neurosis"],
  ["тревог", "anxiety"], ["страх", "anxiety"], ["үрей", "anxiety"],
  ["либидо", "libido"], ["влечен", "instinct"], ["инстинкт", "instinct"],
  ["сексуал", "sexual"], ["эдип", "oedipus"], ["кастрац", "castration"],
  ["детств", "childhood"], ["ребён", "child"], ["ребен", "child"], ["балалық", "childhood"],
  ["имен", "names"], ["имён", "names"], ["оговор", "slips"], ["ошибоч", "errors"], ["забыв", "forgetting"], ["забыт", "forgetting"],
  ["симптом", "symptom"], ["ассоциац", "association"], ["толкован", "interpretation"], ["интерпретац", "interpretation"],
  ["желан", "wish"], ["цензур", "censorship"], ["символ", "symbol"], ["остроум", "wit"],
  ["табу", "taboo"], ["тотем", "totem"], ["масс", "group"], ["толп", "group"], ["лидер", "leader"], ["вожд", "leader"],
  ["идеал", "ideal"], ["нарцисс", "narcissism"], ["самолюб", "narcissism"],
  ["отец", "father"], ["отц", "father"], ["әке", "father"], ["мать", "mother"], ["матер", "mother"],
  ["гипноз", "hypnosis"], ["катарс", "catharsis"], ["амбивал", "ambivalence"], ["вины", "guilt"], ["виноват", "guilt"],
  ["удовольств", "pleasure"], ["реальн", "reality"], ["сублимац", "sublimation"], ["фантаз", "fancies"],
  ["бисексуал", "bisexuality"], ["психотерап", "psychotherapy"], ["лечен", "treatment"],
];
// Короткие слова — только целиком, иначе «ана» совпадёт с «анализ», а «сна» — со «снаружи».
const EXACT: Record<string, string> = { "сон": "dream", "сна": "dream", "сне": "dream", "түс": "dream", "түсі": "dream", "ана": "mother", "анасы": "mother", "бала": "child", "вина": "guilt" };
const ENGLISH_STOP = new Set(["what", "does", "did", "freud", "think", "about", "the", "and", "how", "why", "is", "are", "of", "in", "on", "to", "a", "an", "his", "he", "say", "said", "mean", "means", "with", "for"]);

/** Английские поисковые термины из вопроса (до 6, без повторов). */
export function questionTerms(question: string): string[] {
  const words = question.toLowerCase().split(/[^\p{L}-]+/u).filter(Boolean);
  const terms = new Set<string>();
  for (const word of words) {
    if (/^[a-z-]{3,}$/.test(word) && !ENGLISH_STOP.has(word)) terms.add(word);
    if (EXACT[word]) terms.add(EXACT[word]);
    for (const [stem, term] of STEMS) if (word.startsWith(stem)) terms.add(term);
  }
  return [...terms].slice(0, 6);
}
