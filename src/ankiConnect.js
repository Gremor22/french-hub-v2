import { normalizeAnswer, stripAccents } from "./utils.js";

export const ANKI_CONNECT_URL = "http://127.0.0.1:8765";
export const ANKI_VOCAB_STORAGE_KEY = "frenchHubAnkiVocab:v1";
export const ANKI_ATTEMPTS_STORAGE_KEY = "frenchHubAnkiPractice:v1";

// AnkiConnect v1 is intentionally read-only.
const READ_ONLY_ACTIONS = new Set(["version", "deckNames", "findCards", "cardsInfo"]);
const CONTROLLED_NOUNS = new Set(["café", "livre", "étudiant", "étudiante", "voiture", "maison", "film", "école"]);
const CONTROLLED_ER_VERBS = new Set(["parler", "aimer", "habiter", "regarder", "travailler", "étudier"]);
const ER_ENDINGS = {
  je: "e",
  tu: "es",
  nous: "ons"
};

function storageOrDefault(storage) {
  return storage || window.localStorage;
}

function makeFriendlyError(code = "anki_unavailable") {
  const error = new Error("Nie udało się połączyć z Anki. Upewnij się, że Anki jest otwarte i AnkiConnect działa.");
  error.code = code;
  return error;
}

export async function ankiRequest(action, params = {}, options = {}) {
  if (!READ_ONLY_ACTIONS.has(action)) {
    throw makeFriendlyError("anki_read_only_action_denied");
  }
  const fetchImpl = options.fetchImpl || fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 5000);
  try {
    const response = await fetchImpl(options.endpoint || ANKI_CONNECT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, version: 6, params }),
      signal: controller.signal
    });
    if (!response?.ok) throw makeFriendlyError("anki_http_error");
    const payload = await response.json();
    if (!payload || !Object.prototype.hasOwnProperty.call(payload, "result") ||
        !Object.prototype.hasOwnProperty.call(payload, "error")) {
      throw makeFriendlyError("anki_malformed_response");
    }
    if (payload.error) throw makeFriendlyError("anki_permission_or_request_error");
    return payload.result;
  } catch (error) {
    if (error.code?.startsWith("anki_")) throw error;
    console.warn("[AnkiConnect] request unavailable", { action, reason: error?.message || String(error) });
    throw makeFriendlyError(error?.name === "AbortError" ? "anki_timeout" : "anki_unavailable");
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function testAnkiConnection(options = {}) {
  try {
    const version = await ankiRequest("version", {}, options);
    return { ok: true, version };
  } catch (error) {
    console.warn("[AnkiConnect] connection test failed", { code: error.code || "anki_unavailable" });
    return { ok: false, error: error.code || "anki_unavailable", messagePl: error.message };
  }
}

export function getAnkiDeckNames(options = {}) {
  return ankiRequest("deckNames", {}, options);
}

export function findAnkiCards(query, options = {}) {
  return ankiRequest("findCards", { query: String(query || "").trim() }, options);
}

export function getAnkiCardsInfo(cardIds, options = {}) {
  return ankiRequest("cardsInfo", { cards: (cardIds || []).map(Number).filter(Number.isFinite) }, options);
}

export function cleanAnkiField(value) {
  const raw = String(value ?? "")
    .replace(/\[sound:[^\]]+\]/gi, " ")
    .replace(/<br\s*\/?>/gi, " ");
  let cleaned = raw.replace(/<[^>]*>/g, " ");
  const entities = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": "\"",
    "&#39;": "'",
    "&apos;": "'"
  };
  cleaned = cleaned.replace(/&(nbsp|amp|lt|gt|quot|#39|apos);/gi, (entity) => entities[entity.toLowerCase()] || " ");
  return cleaned.replace(/\s+/g, " ").trim();
}

export function extractFieldsFromCards(cardsInfo = []) {
  return Array.from(new Set(cardsInfo.flatMap((card) => Object.keys(card?.fields || {})))).sort();
}

function fieldValue(card, fieldName) {
  const field = card?.fields?.[fieldName];
  return cleanAnkiField(typeof field === "object" ? field?.value : field);
}

function stableFallbackId(deckName, fr, pl) {
  const source = `anki-connect|${deckName}|${fr}|${pl}`;
  let hash = 2166136261;
  for (const character of source) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `anki-fallback-${(hash >>> 0).toString(16)}`;
}

function lookupKnownGender(value, lexicon = []) {
  const normalized = stripAccents(normalizeAnswer(value.replace(/^(?:un|une|le|la|l['’])\s*/i, "")));
  const entry = lexicon.find((item) => (
    [item.fr, ...(item.frForms || []), item.frFeminine, item.frPlural]
      .filter(Boolean)
      .some((form) => stripAccents(normalizeAnswer(form)) === normalized)
  ));
  return entry?.gender || null;
}

export function inferAnkiVocabularyMetadata(frenchText, lexicon = []) {
  const original = cleanAnkiField(frenchText);
  const normalized = normalizeAnswer(original);
  const apostropheNormalized = original.replace(/[’]/g, "'");
  const result = {
    fr: original,
    type: "unknown",
    gender: null,
    plural: null,
    verbGroup: null,
    adjectiveForms: null,
    incomplete: true
  };
  const singularMatch = apostropheNormalized.match(/^(un|une|le|la)\s+(.+)$/i);
  if (singularMatch) {
    result.fr = singularMatch[2].trim();
    result.type = "noun";
    result.gender = /^(un|le)$/i.test(singularMatch[1]) ? "m" : "f";
    result.incomplete = false;
    return result;
  }
  const elidedMatch = apostropheNormalized.match(/^l'(.+)$/i);
  if (elidedMatch) {
    result.fr = elidedMatch[1].trim();
    result.type = "noun";
    result.gender = lookupKnownGender(result.fr, lexicon);
    result.incomplete = !result.gender;
    return result;
  }
  const pluralMatch = apostropheNormalized.match(/^(des|les)\s+(.+)$/i);
  if (pluralMatch) {
    result.fr = pluralMatch[2].trim();
    result.type = "noun";
    result.plural = result.fr;
    result.incomplete = true;
    return result;
  }
  if (normalized.endsWith("er") && !normalized.includes(" ")) {
    result.type = "verb";
    result.verbGroup = "er";
    result.incomplete = false;
    return result;
  }
  if (original.includes(" ")) {
    result.type = "expression";
    result.incomplete = false;
  }
  return result;
}

export function getCachedAnkiVocabulary(storage) {
  try {
    const parsed = JSON.parse(storageOrDefault(storage).getItem(ANKI_VOCAB_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedAnkiVocabulary(items, storage) {
  storageOrDefault(storage).setItem(ANKI_VOCAB_STORAGE_KEY, JSON.stringify(items || []));
  return items || [];
}

function convertCardToVocabulary(card, mapping, options = {}) {
  const rawFrench = fieldValue(card, mapping.frenchField);
  const rawPolish = fieldValue(card, mapping.polishField);
  if (!rawFrench || !rawPolish) return null;
  const inferred = inferAnkiVocabularyMetadata(rawFrench, options.lexicon || []);
  const now = options.now || new Date().toISOString();
  const cardId = card.cardId ?? card.cardID ?? null;
  const deckName = cleanAnkiField(card.deckName || mapping.deckName || "");
  const fieldTags = mapping.tagsField
    ? fieldValue(card, mapping.tagsField).split(/[,\s]+/).map((tag) => tag.trim()).filter(Boolean)
    : [];
  const fieldsByLowerName = Object.fromEntries(Object.keys(card.fields || {}).map((name) => [name.toLowerCase(), name]));
  const firstMappedField = (names) => {
    const fieldName = names.map((name) => fieldsByLowerName[name.toLowerCase()]).find(Boolean);
    return fieldName ? fieldValue(card, fieldName) : "";
  };
  const exampleFr = firstMappedField(["French Sentence", "Example", "Sentence", "Phrase"]);
  const examplePl = firstMappedField(["Polish Sentence", "Example Polish", "Translation", "Tłumaczenie"]);
  return {
    id: cardId != null ? `anki-card-${cardId}` : stableFallbackId(deckName, inferred.fr, rawPolish),
    source: "anki-connect",
    ankiCardId: cardId,
    ankiNoteId: card.note ?? card.noteId ?? null,
    deckName,
    querySource: mapping.querySource || "",
    fr: inferred.fr,
    pl: rawPolish,
    exampleFr: exampleFr && exampleFr !== rawFrench ? exampleFr : "",
    examplePl: examplePl && examplePl !== rawPolish ? examplePl : "",
    rawFields: Object.fromEntries(Object.entries(card.fields || {}).map(([key, value]) => [key, fieldValue(card, key)])),
    fieldMappingUsed: { frenchField: mapping.frenchField, polishField: mapping.polishField, tagsField: mapping.tagsField || "" },
    type: inferred.type,
    gender: inferred.gender,
    plural: inferred.plural,
    verbGroup: inferred.verbGroup,
    adjectiveForms: inferred.adjectiveForms,
    tags: Array.from(new Set([...(Array.isArray(card.tags) ? card.tags : []), ...fieldTags])),
    difficulty: "hard",
    incomplete: inferred.incomplete,
    importedAt: now,
    lastSyncedAt: now,
    lastPracticedAt: null,
    correctCount: 0,
    almostCount: 0,
    wrongCount: 0,
    knownStatus: "hard",
    metadataEdited: false
  };
}

export function importAnkiCardsToVocab(cardsInfo, mapping, options = {}) {
  const storage = storageOrDefault(options.storage);
  const existing = getCachedAnkiVocabulary(storage);
  const byKey = new Map(existing.map((item) => [item.ankiCardId != null ? `card:${item.ankiCardId}` : item.id, item]));
  for (const card of cardsInfo || []) {
    const imported = convertCardToVocabulary(card, mapping, options);
    if (!imported) continue;
    const key = imported.ankiCardId != null ? `card:${imported.ankiCardId}` : imported.id;
    const previous = byKey.get(key);
    if (!previous) {
      byKey.set(key, imported);
      continue;
    }
    const preserveMetadata = previous.metadataEdited && !options.overwriteMetadata;
    byKey.set(key, {
      ...previous,
      ...imported,
      ...(preserveMetadata ? {
        type: previous.type,
        gender: previous.gender,
        plural: previous.plural,
        verbGroup: previous.verbGroup,
        adjectiveForms: previous.adjectiveForms,
        incomplete: previous.incomplete,
        metadataEdited: true
      } : {}),
      id: previous.id,
      importedAt: previous.importedAt,
      lastPracticedAt: previous.lastPracticedAt,
      correctCount: previous.correctCount || 0,
      almostCount: previous.almostCount || 0,
      wrongCount: previous.wrongCount || 0,
      knownStatus: previous.knownStatus || imported.knownStatus,
      difficulty: previous.difficulty || imported.difficulty
    });
  }
  return saveCachedAnkiVocabulary(Array.from(byKey.values()), storage);
}

export function updateCachedAnkiWord(wordId, updates, storage) {
  const items = getCachedAnkiVocabulary(storage).map((item) => item.id === wordId
    ? { ...item, ...updates, metadataEdited: true }
    : item);
  saveCachedAnkiVocabulary(items, storage);
  return items.find((item) => item.id === wordId) || null;
}

export function deleteCachedAnkiWord(wordId, storage) {
  const items = getCachedAnkiVocabulary(storage).filter((item) => item.id !== wordId);
  saveCachedAnkiVocabulary(items, storage);
  return items;
}

export async function refreshCachedAnkiVocabulary(options = {}) {
  const storage = storageOrDefault(options.storage);
  const existing = getCachedAnkiVocabulary(storage);
  const cards = existing.filter((item) => item.ankiCardId != null);
  if (!cards.length) return existing;
  const info = await getAnkiCardsInfo(cards.map((item) => item.ankiCardId), options);
  for (const card of info) {
    const previous = cards.find((item) => item.ankiCardId === (card.cardId ?? card.cardID));
    if (!previous?.fieldMappingUsed) continue;
    importAnkiCardsToVocab([card], {
      ...previous.fieldMappingUsed,
      querySource: previous.querySource
    }, { ...options, storage });
  }
  return getCachedAnkiVocabulary(storage);
}

function seededShuffle(items, seed = 1) {
  let value = Number(seed) || 1;
  const output = [...items];
  for (let index = output.length - 1; index > 0; index -= 1) {
    value = (value * 1664525 + 1013904223) >>> 0;
    const swapIndex = value % (index + 1);
    [output[index], output[swapIndex]] = [output[swapIndex], output[index]];
  }
  return output;
}

function acceptedSentence(sentence) {
  return [sentence, sentence.replace(/\.$/, ""), sentence.toLowerCase(), sentence.toLowerCase().replace(/\.$/, "")];
}

function generatedExercise(word, suffix, data) {
  return {
    id: `anki-${word.id}-${suffix}`,
    moduleId: "anki-vocab-practice",
    phase: "generated_practice",
    generated: true,
    source: "anki-connect",
    sourceWordIds: [word.id],
    sourceWord: { id: word.id, fr: word.fr, pl: word.pl, type: word.type, knownStatus: word.knownStatus },
    difficulty: 1,
    preAttemptHintPl: "Wykorzystaj znaną konstrukcję i podane słowo.",
    errorFocus: ["anki_vocabulary_review"],
    ...data
  };
}

function nounExercises(word, certified) {
  const noun = normalizeAnswer(word.fr);
  if (!word.gender || !CONTROLLED_NOUNS.has(noun)) return [];
  const indefinite = word.gender === "m" ? "un" : "une";
  const definite = /^[aeiouyéèêëàâîïôùûüh]/i.test(noun) ? "l’" : word.gender === "m" ? "le " : "la ";
  const jAi = `J’ai ${indefinite} ${word.fr}.`;
  const aime = `J’aime ${definite}${word.fr}.`;
  const output = [];
  if (certified.has("indefinite-articles")) {
    output.push(generatedExercise(word, "indefinite", {
      type: "short_answer",
      promptPl: `Napisz po francusku: Mam ${word.pl}.`,
      expectedAnswer: jAi,
      correctAnswer: jAi,
      acceptedAnswers: acceptedSentence(jAi),
      targetGrammar: ["indefinite-articles"],
      grammarTargets: [word.gender === "m" ? "article_un_masculine_singular" : "article_une_feminine_singular"],
      articleNoun: word.fr,
      postAttemptExplanationPl: `W tej konstrukcji używamy formy: ${jAi}`
    }));
  }
  if (certified.has("definite-articles")) {
    output.push(generatedExercise(word, "definite", {
      type: "short_answer",
      promptPl: `Napisz po francusku: Lubię ${word.pl}.`,
      expectedAnswer: aime,
      correctAnswer: aime,
      acceptedAnswers: acceptedSentence(aime),
      targetGrammar: ["definite-articles"],
      grammarTargets: [definite === "l’" ? "article_l_apostrophe_vowel" : word.gender === "m" ? "article_le_masculine_singular" : "article_la_feminine_singular"],
      articleNoun: word.fr,
      postAttemptExplanationPl: `W tej konstrukcji używamy formy: ${aime}`
    }));
  }
  return output;
}

function verbExercises(word, certified) {
  const infinitive = normalizeAnswer(word.fr);
  if (word.verbGroup !== "er" || !CONTROLLED_ER_VERBS.has(infinitive) || !certified.has("er-verbs-present")) return [];
  const stem = word.fr.slice(0, -2);
  return Object.entries(ER_ENDINGS).map(([pronoun, ending]) => {
    const displayPronoun = pronoun.charAt(0).toUpperCase() + pronoun.slice(1);
    const sentence = `${displayPronoun} ${stem}${ending}.`;
    return generatedExercise(word, `er-${pronoun}`, {
      type: "short_answer",
      promptPl: `Uzupełnij zdanie z czasownikiem „${word.fr}”: ${displayPronoun} ___.`,
      expectedAnswer: sentence,
      correctAnswer: sentence,
      acceptedAnswers: acceptedSentence(sentence),
      targetGrammar: ["er-verbs-present"],
      grammarTargets: [`er_${pronoun}_${ending}`],
      postAttemptExplanationPl: `Dla ${pronoun} regularny czasownik -er przyjmuje końcówkę -${ending}: ${sentence}`
    });
  });
}

function freeRecallExercise(word, direction = "fr-pl") {
  const fromFrench = direction === "fr-pl";
  const expected = fromFrench ? word.pl : word.fr;
  return generatedExercise(word, `${fromFrench ? "free" : "reverse"}-${direction}`, {
    type: "short_answer",
    ankiPracticeMode: fromFrench ? "free_recall" : "reverse_recall",
    promptPl: fromFrench ? `Co znaczy „${word.fr}”?` : `Napisz po francusku: ${word.pl}.`,
    expectedAnswer: expected,
    correctAnswer: expected,
    acceptedAnswers: [expected, normalizeAnswer(expected)],
    targetGrammar: [],
    grammarTargets: ["vocabulary_recognition"],
    preAttemptHintPl: "Spróbuj odpowiedzieć samodzielnie.",
    postAttemptExplanationPl: `${word.fr} = ${word.pl}.`
  });
}

function revealCardExercise(word) {
  return generatedExercise(word, "learn", {
    type: "anki_reveal",
    ankiPracticeMode: "learn",
    promptPl: word.fr,
    expectedAnswer: word.pl,
    correctAnswer: word.pl,
    acceptedAnswers: [word.pl],
    targetGrammar: [],
    grammarTargets: ["vocabulary_exposure"],
    preAttemptHintPl: "",
    postAttemptExplanationPl: `${word.fr} = ${word.pl}.`,
    exampleFr: word.exampleFr || "",
    examplePl: word.examplePl || ""
  });
}

function assistedRecallExercise(word) {
  return generatedExercise(word, "assisted", {
    type: "short_answer",
    ankiPracticeMode: "assisted_recall",
    promptPl: `Co znaczy „${word.fr}”?`,
    expectedAnswer: word.pl,
    correctAnswer: word.pl,
    acceptedAnswers: [word.pl, normalizeAnswer(word.pl)],
    targetGrammar: [],
    grammarTargets: ["vocabulary_recognition"],
    preAttemptHintPl: "Możesz najpierw spróbować albo skorzystać z podpowiedzi.",
    postAttemptExplanationPl: `${word.fr} = ${word.pl}.`,
    hintPl: word.type && word.type !== "unknown"
      ? `Typ słowa: ${word.type}. Pierwsza litera znaczenia: ${word.pl.charAt(0)}…`
      : `Pierwsza litera znaczenia: ${word.pl.charAt(0)}…`
  });
}

function multipleChoiceExercise(word, allWords, seed) {
  const different = allWords.filter((item) => item.id !== word.id && normalizeAnswer(item.pl) !== normalizeAnswer(word.pl));
  const sameType = different.filter((item) => item.type === word.type && word.type !== "unknown");
  const pool = [...sameType, ...different.filter((item) => !sameType.includes(item))];
  const meanings = Array.from(new Set(pool.map((item) => item.pl))).slice(0, 3);
  if (!meanings.length) return null;
  const options = seededShuffle([word.pl, ...meanings], seed);
  return generatedExercise(word, "multiple-choice", {
    type: "multiple_choice",
    ankiPracticeMode: "multiple_choice",
    promptPl: `Co znaczy „${word.fr}”?`,
    options,
    expectedAnswer: word.pl,
    correctAnswer: word.pl,
    acceptedAnswers: [word.pl],
    targetGrammar: [],
    grammarTargets: ["vocabulary_recognition"],
    preAttemptHintPl: "Wybierz znaczenie, które najlepiej pasuje do słowa.",
    postAttemptExplanationPl: `${word.fr} = ${word.pl}.`
  });
}

function wordNeedsScaffold(word) {
  return !word.lastPracticedAt || word.knownStatus === "hard" || (word.wrongCount || 0) > (word.correctCount || 0);
}

function scaffoldedWordExercises(word, allWords, seed) {
  const steps = [revealCardExercise(word)];
  const choice = multipleChoiceExercise(word, allWords, seed);
  if (choice) steps.push(choice);
  steps.push(assistedRecallExercise(word), freeRecallExercise(word));
  return steps;
}

export function generateAnkiPracticeSet({ words, wordIds, count = 5, mode = "mixed_review", certifiedGrammar = [], seed = 1 }) {
  const selected = seededShuffle(
    (words || []).filter((word) => !wordIds?.length || wordIds.includes(word.id)),
    seed
  ).slice(0, Math.max(0, count));
  const certified = new Set(certifiedGrammar);
  const candidates = [];
  selected.forEach((word, index) => {
    if (mode === "recognition") {
      const choice = multipleChoiceExercise(word, words || [], seed + index);
      candidates.push(choice || revealCardExercise(word));
      return;
    }
    if (wordNeedsScaffold(word)) {
      candidates.push(...scaffoldedWordExercises(word, words || [], seed + index));
      return;
    }
    candidates.push(freeRecallExercise(word), freeRecallExercise(word, "pl-fr"));
    if (!word.incomplete && (word.correctCount || 0) >= 2) {
      if (word.type === "noun") candidates.push(...nounExercises(word, certified));
      if (word.type === "verb") candidates.push(...verbExercises(word, certified));
    }
  });
  return candidates;
}

export function recordAnkiPracticeAttempt(exercise, validation, userAnswer, options = {}) {
  const storage = storageOrDefault(options.storage);
  const status = validation.status || "wrong";
  const practicedAt = options.now || new Date().toISOString();
  const words = getCachedAnkiVocabulary(storage).map((word) => {
    if (!(exercise.sourceWordIds || []).includes(word.id)) return word;
    return {
      ...word,
      lastPracticedAt: practicedAt,
      correctCount: (word.correctCount || 0) + (status === "correct" ? 1 : 0),
      almostCount: (word.almostCount || 0) + (status === "almost" ? 1 : 0),
      wrongCount: (word.wrongCount || 0) + (status === "wrong" ? 1 : 0),
      knownStatus: status === "wrong" ? "hard" : status === "correct" && word.knownStatus === "new" ? "learning" : word.knownStatus
    };
  });
  saveCachedAnkiVocabulary(words, storage);
  let attempts = [];
  try {
    attempts = JSON.parse(storage.getItem(ANKI_ATTEMPTS_STORAGE_KEY) || "[]");
  } catch {
    attempts = [];
  }
  attempts.push({
    timestamp: practicedAt,
    profileId: options.profileId || null,
    exerciseId: exercise.id,
    generatedPractice: true,
    ankiVocabularyPractice: true,
    source: "anki-connect",
    sourceWordIds: [...(exercise.sourceWordIds || [])],
    status,
    userAnswer
  });
  storage.setItem(ANKI_ATTEMPTS_STORAGE_KEY, JSON.stringify(attempts));
  return words;
}

export function getAnkiCacheSummary(storage) {
  const words = getCachedAnkiVocabulary(storage);
  const incomplete = words.filter((word) => word.incomplete).length;
  const hard = words.filter((word) => word.knownStatus === "hard" || word.difficulty === "hard").length;
  const lastSyncedAt = words.map((word) => word.lastSyncedAt).filter(Boolean).sort().at(-1) || null;
  return {
    total: words.length,
    usable: words.length - incomplete,
    incomplete,
    hard,
    lastSyncedAt
  };
}
