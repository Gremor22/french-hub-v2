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

/** @typedef {"sentence-ready"|"recognition-only"|"needs-review"|"invalid"} AnkiPracticeStatus */
/** @typedef {"heuristic"|"lexicon"|"manual"|"ai"|"legacy"} AnkiMetadataSource */

const VALID_PRACTICE_STATUSES = new Set(["sentence-ready", "recognition-only", "needs-review", "invalid"]);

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

const RECOGNITION_ONLY_WORD_TYPES = new Set([
  "unknown", "adverb", "preposition", "conjunction", "expression",
  "pronoun", "numeral", "determiner", "interjection"
]);

export function isMetadataSufficientForSafeSentences(word) {
  const fr = normalizeAnswer(word?.fr || "");
  if (!fr || !cleanAnkiField(word?.pl)) return false;
  if (RECOGNITION_ONLY_WORD_TYPES.has(word.type)) return false;
  if (word.type === "noun" && word.gender && CONTROLLED_NOUNS.has(fr)) return true;
  if (word.type === "verb" && word.verbGroup === "er" && CONTROLLED_ER_VERBS.has(fr)) return true;
  return false;
}

export function getAnkiWordPracticeStatus(word) {
  const fr = cleanAnkiField(word?.fr);
  const pl = cleanAnkiField(word?.pl);

  if (!fr || !pl) {
    return {
      practiceStatus: "invalid",
      usableForRecognition: false,
      usableForReverseRecall: false,
      usableForSentences: false,
      practiceable: false
    };
  }

  const metadataSource = word.metadataSource || (word.metadataEdited ? "manual" : "legacy");

  if (metadataSource === "ai" && !word.metadataEdited) {
    return {
      practiceStatus: "needs-review",
      usableForRecognition: true,
      usableForReverseRecall: true,
      usableForSentences: false,
      practiceable: true
    };
  }

  let practiceStatus = word.practiceStatus && VALID_PRACTICE_STATUSES.has(word.practiceStatus)
    ? word.practiceStatus
    : null;

  if (!practiceStatus) {
    if (metadataSource === "ai") {
      practiceStatus = "needs-review";
    } else if (isMetadataSufficientForSafeSentences(word)) {
      practiceStatus = "sentence-ready";
    } else {
      practiceStatus = "recognition-only";
    }
  }

  if (practiceStatus === "needs-review") {
    return {
      practiceStatus: "needs-review",
      usableForRecognition: true,
      usableForReverseRecall: true,
      usableForSentences: false,
      practiceable: true
    };
  }

  if (practiceStatus === "invalid") {
    return {
      practiceStatus: "invalid",
      usableForRecognition: false,
      usableForReverseRecall: false,
      usableForSentences: false,
      practiceable: false
    };
  }

  if (RECOGNITION_ONLY_WORD_TYPES.has(word.type)) {
    practiceStatus = "recognition-only";
  }

  if (practiceStatus === "sentence-ready" && !isMetadataSufficientForSafeSentences(word)) {
    practiceStatus = "recognition-only";
  }

  const usableForSentences = practiceStatus === "sentence-ready" && isMetadataSufficientForSafeSentences(word);
  return {
    practiceStatus,
    usableForRecognition: true,
    usableForReverseRecall: true,
    usableForSentences,
    practiceable: true
  };
}

export function enrichAnkiWordMetadata(word) {
  const status = getAnkiWordPracticeStatus(word);
  return {
    ...word,
    practiceStatus: status.practiceStatus,
    usableForRecognition: status.usableForRecognition,
    usableForReverseRecall: status.usableForReverseRecall,
    usableForSentences: status.usableForSentences,
    practiceable: status.practiceable,
    incomplete: status.practiceStatus === "invalid" || !status.usableForSentences,
    metadataSource: word.metadataSource || (word.metadataEdited ? "manual" : "legacy"),
    metadataConfidence: word.metadataConfidence ?? null
  };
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
    incomplete: true,
    metadataSource: "heuristic",
    metadataConfidence: null
  };
  const singularMatch = apostropheNormalized.match(/^(un|une|le|la)\s+(.+)$/i);
  if (singularMatch) {
    result.fr = singularMatch[2].trim();
    result.type = "noun";
    result.gender = /^(un|le)$/i.test(singularMatch[1]) ? "m" : "f";
    result.incomplete = false;
    result.metadataConfidence = 0.9;
    return result;
  }
  const elidedMatch = apostropheNormalized.match(/^l'(.+)$/i);
  if (elidedMatch) {
    result.fr = elidedMatch[1].trim();
    result.type = "noun";
    result.gender = lookupKnownGender(result.fr, lexicon);
    result.incomplete = !result.gender;
    result.metadataSource = result.gender ? "lexicon" : "heuristic";
    result.metadataConfidence = result.gender ? 0.85 : null;
    return result;
  }
  const pluralMatch = apostropheNormalized.match(/^(des|les)\s+(.+)$/i);
  if (pluralMatch) {
    result.fr = pluralMatch[2].trim();
    result.type = "noun";
    result.plural = result.fr;
    result.incomplete = true;
    result.metadataConfidence = 0.6;
    return result;
  }
  if (!normalized.includes(" ")) {
    if (normalized.endsWith("er")) {
      result.type = "verb";
      result.verbGroup = "er";
      result.incomplete = false;
      result.metadataConfidence = 0.85;
      return result;
    }
    if (normalized.endsWith("ir") || normalized.endsWith("re") || normalized.endsWith("oir")) {
      result.type = "verb";
      result.verbGroup = "irregular-or-unknown";
      result.incomplete = true;
      result.metadataConfidence = 0.7;
      return result;
    }
  }
  if (original.includes(" ")) {
    result.type = "expression";
    result.incomplete = true;
    result.metadataConfidence = 0.5;
    return result;
  }
  result.incomplete = true;
  result.metadataConfidence = null;
  return result;
}

export function getCachedAnkiVocabulary(storage) {
  try {
    const parsed = JSON.parse(storageOrDefault(storage).getItem(ANKI_VOCAB_STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.map(enrichAnkiWordMetadata) : [];
  } catch {
    return [];
  }
}

export function stripDerivedAnkiFields(word) {
  const {
    practiceStatus,
    usableForRecognition,
    usableForReverseRecall,
    usableForSentences,
    practiceable,
    ...stored
  } = word;
  return stored;
}

export function saveCachedAnkiVocabulary(items, storage) {
  const stripped = (items || []).map(stripDerivedAnkiFields);
  storageOrDefault(storage).setItem(ANKI_VOCAB_STORAGE_KEY, JSON.stringify(stripped));
  return stripped.map(enrichAnkiWordMetadata);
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
  const metadataSource = inferred.metadataSource || "heuristic";
  const baseWord = {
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
    metadataSource,
    metadataConfidence: inferred.metadataConfidence ?? null,
    importedAt: now,
    lastSyncedAt: now,
    lastPracticedAt: null,
    correctCount: 0,
    almostCount: 0,
    wrongCount: 0,
    knownStatus: "hard",
    metadataEdited: false
  };
  return enrichAnkiWordMetadata(baseWord);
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
        practiceStatus: previous.practiceStatus,
        metadataSource: previous.metadataSource,
        metadataConfidence: previous.metadataConfidence,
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

export function getAnkiPracticeStatusLabelPl(word) {
  const status = word.practiceStatus || getAnkiWordPracticeStatus(word).practiceStatus;
  if (status === "sentence-ready") return "Zdania + słownictwo";
  if (status === "recognition-only") return "Tylko słownictwo";
  if (status === "needs-review") return "Do sprawdzenia";
  if (status === "invalid") return "Nieprawidłowe dane";
  return "Tylko słownictwo";
}

export function updateCachedAnkiWord(wordId, updates, storage) {
  const items = getCachedAnkiVocabulary(storage).map((item) => item.id === wordId
    ? enrichAnkiWordMetadata({
      ...item,
      ...updates,
      metadataEdited: true,
      metadataSource: updates.metadataSource || "manual"
    })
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
  if (word.verbGroup !== "er") return [];
  if (!CONTROLLED_ER_VERBS.has(infinitive) || !certified.has("er-verbs-present")) return [];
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

function interleaveExerciseQueues(queues) {
  const copies = queues.map((queue) => [...queue]);
  const output = [];
  let added = true;
  while (added) {
    added = false;
    for (const queue of copies) {
      if (queue.length) {
        output.push(queue.shift());
        added = true;
      }
    }
  }
  return output;
}

export function hasConsecutiveSameWord(exercises) {
  for (let index = 1; index < exercises.length; index += 1) {
    const previousId = exercises[index - 1]?.sourceWordIds?.[0];
    const currentId = exercises[index]?.sourceWordIds?.[0];
    if (previousId && currentId && previousId === currentId) return true;
  }
  return false;
}

export function selectIntensiveLeechWords(words = []) {
  const enriched = (words || []).map(enrichAnkiWordMetadata).filter((word) => word.practiceable);
  return enriched.filter((word) => {
    if (word.knownStatus === "hard" || word.difficulty === "hard") return true;
    if ((word.wrongCount || 0) > (word.correctCount || 0)) return true;
    if ((word.tags || []).some((tag) => /leech|trudne/i.test(String(tag)))) return true;
    return false;
  }).sort((left, right) => (right.wrongCount || 0) - (left.wrongCount || 0));
}

function buildIntensiveLeechSequence(word, allWords, seed, certified) {
  const steps = [revealCardExercise(word)];
  const choice = multipleChoiceExercise(word, allWords, seed);
  if (choice) steps.push(choice);
  steps.push(
    assistedRecallExercise(word),
    freeRecallExercise(word),
    freeRecallExercise(word, "pl-fr")
  );
  if (word.usableForSentences) {
    const nounTemplates = nounExercises(word, certified);
    const verbTemplates = verbExercises(word, certified);
    if (nounTemplates.length) steps.push(nounTemplates[0]);
    else if (verbTemplates.length) steps.push(verbTemplates[0]);
  }
  return steps.map((exercise) => ({
    ...exercise,
    ankiIntensiveLeech: true,
    id: exercise.id.replace(/^anki-/, "anki-leech-")
  }));
}

function scheduleIntensiveRepeats(exercises, repeatSteps, seed, minGap = 3) {
  const output = [...exercises];
  let anchor = Math.max(0, output.length - 1);
  repeatSteps.forEach((repeat, index) => {
    const gap = minGap + ((seed + index) % 3);
    const insertAt = Math.min(output.length, anchor + gap);
    output.splice(insertAt, 0, repeat);
    anchor = insertAt;
  });
  return output;
}

export function generateIntensiveLeechPracticeSet({ words, certifiedGrammar = [], seed = 1 }) {
  const leechWords = selectIntensiveLeechWords(words);
  if (!leechWords.length) return [];
  const certified = new Set(certifiedGrammar);
  const sequences = leechWords.map((word, index) =>
    buildIntensiveLeechSequence(word, leechWords, seed + index, certified)
  );
  const interleaved = interleaveExerciseQueues(sequences);
  const repeatQueues = leechWords.map((word, index) => [
    assistedRecallExercise(word),
    freeRecallExercise(word, "pl-fr")
  ].map((exercise) => ({
    ...exercise,
    ankiIntensiveLeech: true,
    id: `anki-leech-repeat-${word.id}-${index}-${exercise.ankiPracticeMode}`
  })));
  const repeatSteps = interleaveExerciseQueues(repeatQueues);
  return scheduleIntensiveRepeats(interleaved, repeatSteps, seed);
}

export function injectIntensiveLeechRetry(exercises, currentIndex, word, allWords, seed = 1) {
  const retryExercise = {
    ...assistedRecallExercise(word),
    ankiIntensiveLeech: true,
    id: `anki-leech-retry-${word.id}-${seed}-${currentIndex}`
  };
  const gap = 3 + (seed % 3);
  const insertAt = Math.min(exercises.length, currentIndex + 1 + gap);
  const next = [...exercises];
  next.splice(insertAt, 0, retryExercise);
  return next;
}

export function generateAnkiPracticeSet({ words, wordIds, count = 5, mode = "mixed_review", certifiedGrammar = [], seed = 1 }) {
  if (mode === "intensive_leeches") {
    const filtered = (words || []).filter((word) => !wordIds?.length || wordIds.includes(word.id));
    return generateIntensiveLeechPracticeSet({ words: filtered, certifiedGrammar, seed });
  }
  const enrichedWords = (words || []).map(enrichAnkiWordMetadata).filter((word) => word.practiceable);
  const selected = seededShuffle(
    enrichedWords.filter((word) => !wordIds?.length || wordIds.includes(word.id)),
    seed
  ).slice(0, Math.max(0, count));
  const certified = new Set(certifiedGrammar);
  const candidates = [];
  selected.forEach((word, index) => {
    if (mode === "recognition") {
      const choice = multipleChoiceExercise(word, enrichedWords, seed + index);
      candidates.push(choice || revealCardExercise(word));
      return;
    }
    if (wordNeedsScaffold(word)) {
      candidates.push(...scaffoldedWordExercises(word, enrichedWords, seed + index));
      return;
    }
    candidates.push(freeRecallExercise(word), freeRecallExercise(word, "pl-fr"));
    if (word.usableForSentences && (word.correctCount || 0) >= 2) {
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
  const sentenceReady = words.filter((word) => word.practiceStatus === "sentence-ready").length;
  const recognitionOnly = words.filter((word) => word.practiceStatus === "recognition-only").length;
  const needsReview = words.filter((word) => word.practiceStatus === "needs-review").length;
  const invalid = words.filter((word) => word.practiceStatus === "invalid").length;
  const practiceable = words.filter((word) => word.practiceable).length;
  const hard = words.filter((word) => word.knownStatus === "hard" || word.difficulty === "hard").length;
  const lastSyncedAt = words.map((word) => word.lastSyncedAt).filter(Boolean).sort().at(-1) || null;
  return {
    total: words.length,
    practiceable,
    sentenceReady,
    recognitionOnly,
    needsReview,
    invalid,
    hard,
    lastSyncedAt,
    /** @deprecated use practiceable — words eligible for vocabulary practice (not invalid) */
    usable: practiceable,
    /** @deprecated count of words not ready for safe sentence generation */
    incomplete: recognitionOnly + needsReview + invalid
  };
}
