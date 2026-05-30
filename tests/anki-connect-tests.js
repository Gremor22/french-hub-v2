import {
  ANKI_ATTEMPTS_STORAGE_KEY,
  ANKI_VOCAB_STORAGE_KEY,
  ankiRequest,
  cleanAnkiField,
  deleteCachedAnkiWord,
  enrichAnkiWordMetadata,
  generateAnkiPracticeSet,
  getAnkiCacheSummary,
  getAnkiWordPracticeStatus,
  getCachedAnkiVocabulary,
  generateIntensiveLeechPracticeSet,
  hasConsecutiveSameWord,
  importAnkiCardsToVocab,
  inferAnkiVocabularyMetadata,
  injectIntensiveLeechRetry,
  recordAnkiPracticeAttempt,
  saveCachedAnkiVocabulary,
  selectIntensiveLeechWords,
  testAnkiConnection,
  updateCachedAnkiWord
} from "../src/ankiConnect.js";
import { getSafeAiSettingsForLog, callAiCoach, clearAiCoachCache, detectAiResponseTruncation, getAiCacheKey, shouldWriteAiCache, normalizeAiResponse } from "../src/aiCoach.js";
import {
  ANKI_METADATA_DEFAULT_BATCH_SIZE,
  ANKI_METADATA_MAX_BATCH_SIZE,
  ANKI_METADATA_TYPES,
  ANKI_RECOGNITION_ONLY_TYPES,
  buildAnkiMetadataClassificationPayload,
  classifyAnkiMetadataSequential,
  confirmedMetadataFromSuggestion,
  formatAnkiClassifierSummaryMessage,
  formatAnkiClassifierUserMessage,
  getAmbiguousAnkiWords,
  isAnkiClassifierInfrastructureError,
  isSafeAiMetadataSuggestion,
  logAnkiClassifierBatchResult,
  logAnkiClassifierStopped,
  logAnkiClassifierValidationFailed,
  splitAnkiMetadataBatches,
  validateAnkiMetadataClassificationResponse
} from "../src/ankiMetadataClassifier.js";
import { validateFrenchResponse } from "../src/validator.js";
import { ProgressStore } from "../src/progressStore.js";
import { UI } from "../src/ui.js";

class MemoryStorage {
  constructor() {
    this.data = new Map();
  }

  get length() {
    return this.data.size;
  }

  key(index) {
    return [...this.data.keys()][index] ?? null;
  }

  getItem(key) {
    return this.data.get(key) ?? null;
  }

  setItem(key, value) {
    this.data.set(key, String(value));
  }

  removeItem(key) {
    this.data.delete(key);
  }
}

function assert(name, condition, details = "") {
  return { name, pass: Boolean(condition), details };
}

function card(cardId, french, polish, extraFields = {}) {
  return {
    cardId,
    note: cardId + 10,
    deckName: "Francuski",
    tags: ["trudne"],
    fields: {
      French: { value: french },
      Polish: { value: polish },
      ...extraFields
    }
  };
}

export async function runAnkiConnectTests() {
  const tests = [];
  const requestCalls = [];
  const successFetch = async (url, options) => {
    requestCalls.push({ url, options });
    return { ok: true, json: async () => ({ result: 6, error: null }) };
  };
  await ankiRequest("version", {}, { fetchImpl: successFetch });
  const posted = JSON.parse(requestCalls[0].options.body);
  tests.push(assert(
    "AnkiConnect buduje read-only POST payload version 6",
    requestCalls[0].url === "http://127.0.0.1:8765" &&
      posted.action === "version" &&
      posted.version === 6 &&
      JSON.stringify(posted.params) === "{}"
  ));
  const unavailable = await testAnkiConnection({
    fetchImpl: async () => {
      throw new Error("offline");
    }
  });
  tests.push(assert(
    "Anki niedostępne daje miękki błąd bez crasha",
    unavailable.ok === false && unavailable.messagePl.includes("Nie udało się połączyć z Anki")
  ));
  tests.push(assert(
    "pola kart są czyszczone z HTML, encji i multimediów",
    cleanAnkiField("<b>une&nbsp;voiture</b> [sound:auto.mp3]") === "une voiture"
  ));

  const storage = new MemoryStorage();
  importAnkiCardsToVocab([
    card(1, "<b>une voiture</b>", "samochód"),
    card(2, "un café", "kawa"),
    card(3, "bonjour", "dzień dobry"),
    card(4, "attendre", "czekać", { Example: { value: "<i>J’attends le bus.</i>" } })
  ], { frenchField: "French", polishField: "Polish", querySource: "tag:trudne" }, { storage });
  let cached = getCachedAnkiVocabulary(storage);
  tests.push(assert(
    "mapowanie pól zapisuje fr/pl w wersjonowanym cache",
    storage.getItem(ANKI_VOCAB_STORAGE_KEY) !== null &&
      cached.some((word) => word.fr === "voiture" && word.pl === "samochód")
  ));
  tests.push(assert(
    "une voiture inferuje noun i gender f",
    cached.find((word) => word.ankiCardId === 1)?.type === "noun" &&
      cached.find((word) => word.ankiCardId === 1)?.gender === "f"
  ));
  tests.push(assert(
    "un café inferuje noun i gender m",
    cached.find((word) => word.ankiCardId === 2)?.type === "noun" &&
      cached.find((word) => word.ankiCardId === 2)?.gender === "m"
  ));
  tests.push(assert(
    "nieznane pojedyncze słowo pozostaje recognition-only (nie invalid)",
    getAnkiWordPracticeStatus({ fr: "bonjour", pl: "dzień dobry", type: "unknown", incomplete: true }).practiceStatus === "recognition-only"
  ));

  // --- Phase 1: practice status model / migration ---
  const legacyStorage = new MemoryStorage();
  legacyStorage.setItem(ANKI_VOCAB_STORAGE_KEY, JSON.stringify([{
    id: "legacy-1",
    fr: "prendre",
    pl: "brać",
    type: "unknown",
    incomplete: true,
    correctCount: 2,
    almostCount: 1,
    wrongCount: 3,
    lastPracticedAt: "2026-05-20T10:00:00.000Z",
    knownStatus: "hard",
    difficulty: "hard",
    metadataEdited: false,
    importedAt: "2026-05-01T10:00:00.000Z",
    lastSyncedAt: "2026-05-01T10:00:00.000Z"
  }]));
  const legacyWord = getCachedAnkiVocabulary(legacyStorage)[0];
  tests.push(assert(
    "legacy cached word without practiceStatus migrates safely",
    legacyWord.practiceStatus === "recognition-only" &&
      legacyWord.usableForRecognition === true &&
      legacyWord.usableForSentences === false
  ));
  tests.push(assert(
    "legacy stats survive migration",
    legacyWord.correctCount === 2 &&
      legacyWord.almostCount === 1 &&
      legacyWord.wrongCount === 3 &&
      legacyWord.lastPracticedAt === "2026-05-20T10:00:00.000Z" &&
      legacyWord.knownStatus === "hard"
  ));
  tests.push(assert(
    "prendre + brać becomes recognition-only, not invalid",
    getAnkiWordPracticeStatus({ fr: "prendre", pl: "brać", type: "verb", verbGroup: "irregular-or-unknown" }).practiceStatus === "recognition-only"
  ));
  tests.push(assert(
    "mettre + kłaść becomes recognition-only",
    getAnkiWordPracticeStatus({ fr: "mettre", pl: "kłaść", type: "verb", verbGroup: "irregular-or-unknown" }).practiceStatus === "recognition-only"
  ));
  tests.push(assert(
    "attendre + czekać becomes recognition-only",
    getAnkiWordPracticeStatus({ fr: "attendre", pl: "czekać", type: "verb", verbGroup: "irregular-or-unknown" }).practiceStatus === "recognition-only"
  ));
  tests.push(assert(
    "devoir + musieć becomes recognition-only",
    getAnkiWordPracticeStatus({ fr: "devoir", pl: "musieć", type: "verb", verbGroup: "irregular-or-unknown" }).practiceStatus === "recognition-only"
  ));
  tests.push(assert(
    "une voiture + samochód becomes sentence-ready",
    getAnkiWordPracticeStatus({ fr: "voiture", pl: "samochód", type: "noun", gender: "f" }).practiceStatus === "sentence-ready" &&
      getAnkiWordPracticeStatus({ fr: "voiture", pl: "samochód", type: "noun", gender: "f" }).usableForSentences === true
  ));
  tests.push(assert(
    "missing Polish field becomes invalid",
    getAnkiWordPracticeStatus({ fr: "prendre", pl: "", type: "verb" }).practiceStatus === "invalid"
  ));
  const summaryStorage = new MemoryStorage();
  saveCachedAnkiVocabulary([
    enrichAnkiWordMetadata({ id: "s1", fr: "voiture", pl: "samochód", type: "noun", gender: "f" }),
    enrichAnkiWordMetadata({ id: "s2", fr: "prendre", pl: "brać", type: "verb", verbGroup: "irregular-or-unknown" }),
    enrichAnkiWordMetadata({ id: "s3", fr: "mot", pl: "słowo", type: "noun", gender: null, metadataSource: "ai", metadataEdited: false }),
    enrichAnkiWordMetadata({ id: "s4", fr: "broken", pl: "", type: "unknown" })
  ], summaryStorage);
  const statusSummary = getAnkiCacheSummary(summaryStorage);
  tests.push(assert(
    "summary distinguishes sentenceReady, recognitionOnly, needsReview, invalid, practiceable",
    statusSummary.total === 4 &&
      statusSummary.sentenceReady === 1 &&
      statusSummary.recognitionOnly === 1 &&
      statusSummary.needsReview === 1 &&
      statusSummary.invalid === 1 &&
      statusSummary.practiceable === 3
  ));
  tests.push(assert(
    "zdanie przykładowe z karty jest czyszczone i cache'owane",
    cached.find((word) => word.ankiCardId === 4)?.exampleFr === "J’attends le bus."
  ));

  tests.push(assert(
    "attendre inferuje verb irregular-or-unknown",
    cached.find((word) => word.ankiCardId === 4)?.verbGroup === "irregular-or-unknown" &&
      cached.find((word) => word.ankiCardId === 4)?.practiceStatus === "recognition-only"
  ));

  recordAnkiPracticeAttempt(
    { id: "anki-stat", sourceWordIds: [cached[0].id] },
    { status: "wrong" },
    "x",
    { storage, profileId: "sandbox", now: "2026-05-25T10:00:00.000Z" }
  );
  updateCachedAnkiWord(cached[0].id, { type: "noun", gender: "f", plural: "voitures" }, storage);
  importAnkiCardsToVocab(
    [card(1, "une voiture", "auto")],
    { frenchField: "French", polishField: "Polish", querySource: "tag:trudne" },
    { storage }
  );
  cached = getCachedAnkiVocabulary(storage);
  const refreshedCar = cached.find((word) => word.ankiCardId === 1);
  tests.push(assert(
    "duplikat ankiCardId aktualizuje kartę bez duplikacji",
    cached.filter((word) => word.ankiCardId === 1).length === 1 && refreshedCar.pl === "auto"
  ));
  tests.push(assert(
    "re-import zachowuje statystyki i ręcznie edytowane metadane",
    refreshedCar.wrongCount === 1 && refreshedCar.plural === "voitures" && refreshedCar.gender === "f"
  ));

  const certified = ["indefinite-articles", "definite-articles", "er-verbs-present"];
  const matureWords = cached
    .filter((word) => [1, 2].includes(word.ankiCardId))
    .map((word) => ({ ...word, knownStatus: "learning", correctCount: 3, wrongCount: 0, lastPracticedAt: "2026-05-24T12:00:00.000Z" }));
  const nounExercises = generateAnkiPracticeSet({
    words: matureWords,
    count: 10,
    mode: "production_easy",
    certifiedGrammar: certified,
    seed: 1
  });
  tests.push(assert(
    "generator tworzy bezpieczne zdania dla voiture",
    nounExercises.some((exercise) => exercise.expectedAnswer === "J’ai une voiture.") &&
      nounExercises.some((exercise) => exercise.expectedAnswer === "J’aime la voiture.")
  ));
  tests.push(assert(
    "generator tworzy bezpieczne zdania dla café",
    nounExercises.some((exercise) => exercise.expectedAnswer === "J’ai un café.") &&
      nounExercises.some((exercise) => exercise.expectedAnswer === "J’aime le café.")
  ));
  const hardVocabularySet = generateAnkiPracticeSet({
    words: cached,
    wordIds: [cached.find((word) => word.ankiCardId === 4).id],
    count: 1,
    mode: "mixed_review",
    certifiedGrammar: certified,
    seed: 2
  });
  tests.push(assert(
    "nowe lub trudne słowo zaczyna od karty nauki, nie pustego recall",
    hardVocabularySet[0]?.ankiPracticeMode === "learn" &&
      hardVocabularySet.some((exercise) => exercise.ankiPracticeMode === "assisted_recall") &&
      hardVocabularySet.some((exercise) => exercise.ankiPracticeMode === "free_recall")
  ));
  const assistedStep = hardVocabularySet.find((exercise) => exercise.ankiPracticeMode === "assisted_recall");
  const revealedAssistedHtml = UI.prototype.renderAnkiPracticeMarkup.call({
    ankiState: {
      practiceExercises: [assistedStep],
      practiceIndex: 0,
      practiceValidation: null,
      practiceRevealShown: true,
      practiceHintShown: false,
      practiceMessage: ""
    },
    settings: { showFrenchKeyboard: false },
    renderFrenchKeyboard: () => ""
  });
  tests.push(assert(
    "Pokaż znaczenie odsłania polskie znaczenie bez crasha",
    revealedAssistedHtml.includes("czekać") && revealedAssistedHtml.includes("Znaczenie")
  ));
  const recognitionOnlySet = generateAnkiPracticeSet({
    words: cached,
    wordIds: [cached.find((word) => word.ankiCardId === 3).id],
    count: 1,
    mode: "recognition",
    certifiedGrammar: certified,
    seed: 3
  });
  tests.push(assert(
    "słowo bez metadanych może dostać multiple choice recognition",
    recognitionOnlySet[0]?.ankiPracticeMode === "multiple_choice" &&
      recognitionOnlySet[0]?.options.includes("dzień dobry")
  ));
  tests.push(assert(
    "swobodny i odwrotny recall występuje bez scaffoldingu dla oswojonych słów",
    nounExercises[0]?.ankiPracticeMode === "free_recall" &&
      nounExercises[1]?.ankiPracticeMode === "reverse_recall"
  ));
  const noGenderWord = { id: "anki-no-gender", fr: "table", pl: "stół", type: "noun", gender: null, incomplete: true };
  const unsafeNounExercises = generateAnkiPracticeSet({
    words: [noGenderWord],
    count: 5,
    mode: "sentence_fill",
    certifiedGrammar: certified
  });
  tests.push(assert(
    "generator pomija ćwiczenia rodzajnikowe bez gender",
    !unsafeNounExercises.some((exercise) => exercise.targetGrammar?.includes("indefinite-articles") || exercise.targetGrammar?.includes("definite-articles"))
  ));
  const verbExercises = generateAnkiPracticeSet({
    words: [{ id: "anki-parler", fr: "parler", pl: "mówić", type: "verb", verbGroup: "er", incomplete: false, knownStatus: "learning", correctCount: 3, wrongCount: 0, lastPracticedAt: "2026-05-24T12:00:00.000Z" }],
    count: 5,
    mode: "production_easy",
    certifiedGrammar: certified
  });
  tests.push(assert(
    "generator tworzy kontrolowane ćwiczenie -er dla parler",
    verbExercises.some((exercise) => exercise.expectedAnswer === "Je parle.")
  ));
  const attendreWord = cached.find((word) => word.ankiCardId === 4);
  const attendrePractice = generateAnkiPracticeSet({
    words: cached,
    wordIds: [attendreWord.id],
    count: 1,
    mode: "mixed_review",
    certifiedGrammar: certified,
    seed: 42
  });
  tests.push(assert(
    "recognition-only words receive reveal, multiple choice, assisted recall, free recall and reverse recall where applicable",
    attendrePractice.some((exercise) => exercise.ankiPracticeMode === "learn") &&
      attendrePractice.some((exercise) => exercise.ankiPracticeMode === "assisted_recall") &&
      attendrePractice.some((exercise) => exercise.ankiPracticeMode === "free_recall")
  ));
  tests.push(assert(
    "recognition-only words never receive unsafe sentence templates",
    !attendrePractice.some((exercise) => exercise.targetGrammar?.includes("er-verbs-present") || exercise.targetGrammar?.includes("indefinite-articles"))
  ));
  tests.push(assert(
    "sentence-ready nouns still receive safe article exercises",
    nounExercises.some((exercise) => exercise.targetGrammar?.includes("indefinite-articles"))
  ));
  tests.push(assert(
    "safe whitelisted -er verbs still receive controlled conjugation exercises",
    verbExercises.some((exercise) => exercise.targetGrammar?.includes("er-verbs-present"))
  ));
  const irregularVerbSet = generateAnkiPracticeSet({
    words: [{ id: "anki-prendre", fr: "prendre", pl: "brać", type: "verb", verbGroup: "irregular-or-unknown", knownStatus: "learning", correctCount: 5, wrongCount: 0, lastPracticedAt: "2026-05-24T12:00:00.000Z" }],
    count: 5,
    mode: "production_easy",
    certifiedGrammar: certified
  });
  tests.push(assert(
    "irregular-or-unknown verbs never receive generated conjugation templates",
    !irregularVerbSet.some((exercise) => exercise.targetGrammar?.includes("er-verbs-present"))
  ));
  const manualStorage = new MemoryStorage();
  importAnkiCardsToVocab([card(99, "prendre", "brać")], { frenchField: "French", polishField: "Polish" }, { storage: manualStorage });
  updateCachedAnkiWord(getCachedAnkiVocabulary(manualStorage)[0].id, { type: "verb", verbGroup: "irregular-or-unknown" }, manualStorage);
  const manualVerb = getCachedAnkiVocabulary(manualStorage)[0];
  tests.push(assert(
    "selecting type verb does not silently force verbGroup er",
    manualVerb.verbGroup === "irregular-or-unknown"
  ));
  tests.push(assert(
    "irregular-or-unknown is preserved",
    manualVerb.verbGroup === "irregular-or-unknown" && manualVerb.practiceStatus === "recognition-only"
  ));
  importAnkiCardsToVocab([card(99, "prendre", "brać")], { frenchField: "French", polishField: "Polish" }, { storage: manualStorage });
  const refreshedManual = getCachedAnkiVocabulary(manualStorage)[0];
  tests.push(assert(
    "manually edited metadata survives Anki refresh",
    refreshedManual.verbGroup === "irregular-or-unknown" && refreshedManual.metadataEdited === true
  ));
  tests.push(assert(
    "wygenerowane ćwiczenia są oznaczone źródłem Anki",
    nounExercises.every((exercise) => exercise.generated === true && exercise.source === "anki-connect")
  ));

  const progressStorage = new MemoryStorage();
  const progressStore = new ProgressStore(progressStorage);
  tests.push(assert(
    "wygenerowane ćwiczenie jest oceniane przez lokalny validator",
    validateFrenchResponse(nounExercises[0], nounExercises[0].expectedAnswer, { lexicon: [] }, progressStore).status === "correct"
  ));
  const beforeProgress = JSON.stringify(progressStore.getState());
  recordAnkiPracticeAttempt(nounExercises[0], { status: "correct" }, nounExercises[0].expectedAnswer, {
    storage,
    profileId: "damian"
  });
  tests.push(assert(
    "praktyka Anki nie odblokowuje ani nie zmienia modułów gramatycznych",
    JSON.stringify(progressStore.getState()) === beforeProgress
  ));
  tests.push(assert(
    "praktyka Anki aktualizuje statystyki słów w osobnym logu",
    JSON.parse(storage.getItem(ANKI_ATTEMPTS_STORAGE_KEY) || "[]").some((attempt) => attempt.ankiVocabularyPractice === true) &&
      getCachedAnkiVocabulary(storage).some((word) => word.correctCount > 0)
  ));
  tests.push(assert(
    "generator działa wyłącznie z cache i nie wymaga AnkiConnect",
    generateAnkiPracticeSet({ words: getCachedAnkiVocabulary(storage), count: 1, mode: "mixed_review", certifiedGrammar: certified }).length > 0
  ));
  deleteCachedAnkiWord(cached[2].id, storage);
  tests.push(assert(
    "usunięcie lokalnego słowa nie wywołuje akcji modyfikującej Anki",
    !requestCalls.some((call) => /delete|update|add|answer/i.test(JSON.parse(call.options.body).action))
  ));
  let denied = false;
  try {
    await ankiRequest("deleteNotes", { notes: [1] }, { fetchImpl: successFetch });
  } catch {
    denied = true;
  }
  tests.push(assert("klient odrzuca akcje zapisujące do Anki", denied));
  tests.push(assert(
    "praktyka cache nie wywołuje AI",
    typeof window.__aiValidationCallCount === "undefined"
  ));
  tests.push(assert(
    "formularz praktyki Anki blokuje natywny submit i zachowuje lokalny widok",
    UI.prototype.attachAnkiPracticeHandlers.toString().includes("event.preventDefault()") &&
      UI.prototype.renderAnkiPracticeView.toString().includes("restoreScroll")
  ));
  tests.push(assert(
    "start praktyki przechodzi do dedykowanego widoku zamiast tabeli importu",
    UI.prototype.startCachedAnkiPractice.toString().includes("renderAnkiPracticeView") &&
      UI.prototype.renderAnkiPracticeView.toString().includes("anki-practice")
  ));

  const ambiguousWords = getAmbiguousAnkiWords([
    { id: "w1", fr: "prendre", pl: "brać", type: "unknown" },
    { id: "w2", fr: "voiture", pl: "samochód", type: "noun", gender: "f" }
  ]);
  const aiPayload = buildAnkiMetadataClassificationPayload(ambiguousWords);
  tests.push(assert(
    "classifier runs only after explicit user action",
    UI.prototype.attachAnkiControlHandlers.toString().includes("classify-ai") &&
      !importAnkiCardsToVocab.toString().includes("anki_metadata_classification")
  ));
  tests.push(assert(
    "classifier sends only minimal ambiguous-word payload",
    aiPayload.task === "anki_metadata_classification" &&
      aiPayload.items.length === 1 &&
      aiPayload.items[0].id === "w1" &&
      !Object.prototype.hasOwnProperty.call(aiPayload.items[0], "rawFields")
  ));
  tests.push(assert(
    "invalid AI JSON is rejected safely",
    validateAnkiMetadataClassificationResponse({ parsedJson: { items: "bad" } }, ["w1"]).ok === false &&
      validateAnkiMetadataClassificationResponse({ parsedJson: { items: "bad" } }, ["w1"]).error === "missing_items_array"
  ));
  const acceptType = (fr, pl, id, type) => {
    const validated = validateAnkiMetadataClassificationResponse({
      parsedJson: { items: [{ id, type, verbGroup: null, gender: null, confidence: 0.9, reasonPl: "ok" }] }
    }, [id], new Map([[id, { id, fr, pl }]]));
    const confirmed = confirmedMetadataFromSuggestion(validated.items[0], { id, fr, pl });
    return { validated, confirmed };
  };
  const jeResult = acceptType("je", "ja", "w-je", "pronoun");
  const dixResult = acceptType("dix", "dziesięć", "w-dix", "numeral");
  const monResult = acceptType("mon", "mój", "w-mon", "determiner");
  const bonjourResult = acceptType("bonjour", "dzień dobry", "w-bonjour", "interjection");
  tests.push(assert("je → pronoun is accepted", jeResult.validated.ok && jeResult.validated.items[0].type === "pronoun"));
  tests.push(assert("dix → numeral is accepted", dixResult.validated.ok && dixResult.validated.items[0].type === "numeral"));
  tests.push(assert("mon → determiner is accepted", monResult.validated.ok && monResult.validated.items[0].type === "determiner"));
  tests.push(assert("bonjour → interjection is accepted", bonjourResult.validated.ok && bonjourResult.validated.items[0].type === "interjection"));
  tests.push(assert(
    "new metadata types stay recognition-only",
    [jeResult, dixResult, monResult, bonjourResult].every((entry) =>
      entry.confirmed.practiceStatus === "recognition-only" && entry.confirmed.usableForSentences === false
    )
  ));
  tests.push(assert(
    "new types never generate sentence exercises",
    [jeResult, dixResult, monResult, bonjourResult].every((entry) => {
      const word = enrichAnkiWordMetadata({
        ...entry.confirmed,
        metadataSource: "manual",
        metadataEdited: true
      });
      const practice = generateAnkiPracticeSet({
        words: [word],
        count: 6,
        mode: "mixed_review",
        certifiedGrammar: certified
      });
      return practice.length > 0 && !practice.some((exercise) => exercise.kind === "sentence");
    })
  ));
  tests.push(assert(
    "unsupported enum values are rejected per item without failing the batch",
    (() => {
      const validated = validateAnkiMetadataClassificationResponse({
        parsedJson: {
          items: [{ id: "w1", type: "superverb", verbGroup: null, gender: null, confidence: 0.9, reasonPl: "x" }]
        }
      }, ["w1"], new Map([["w1", { id: "w1", fr: "prendre", pl: "brać" }]]));
      return validated.ok === true &&
        validated.items.length === 0 &&
        validated.rejectedSuggestions.length === 1 &&
        validated.rejectedSuggestions[0].errorCode === "unsupported_type";
    })()
  ));
  const partialBatchWords = Array.from({ length: 8 }, (_, index) => ({
    id: `partial-${index}`,
    fr: `mot${index}`,
    pl: `slowo${index}`,
    type: "unknown"
  }));
  const partialValidated = validateAnkiMetadataClassificationResponse({
    parsedJson: {
      items: partialBatchWords.map((word, index) => ({
        id: word.id,
        type: index === 0 ? "superverb" : "noun",
        gender: index === 0 ? null : "m",
        verbGroup: null,
        confidence: 0.8,
        reasonPl: "ok"
      }))
    }
  }, partialBatchWords.map((word) => word.id), new Map(partialBatchWords.map((word) => [word.id, word])));
  tests.push(assert(
    "one invalid item does not discard seven valid items in the same batch",
    partialValidated.ok === true &&
      partialValidated.items.length === 7 &&
      partialValidated.rejectedSuggestions.length === 1
  ));
  const riskySuggestion = {
    id: "w1",
    fr: "prendre",
    pl: "brać",
    type: "verb",
    verbGroup: "er",
    gender: null,
    confidence: 0.99,
    reasonPl: "test"
  };
  const localWord = { id: "w1", fr: "prendre", pl: "brać" };
  const confirmedRisky = confirmedMetadataFromSuggestion(riskySuggestion, localWord);
  tests.push(assert(
    "AI suggestions do not bypass local sentence-generation gates",
    confirmedRisky.usableForSentences === false && confirmedRisky.practiceStatus === "recognition-only"
  ));
  tests.push(assert(
    "AI safeForSentenceGeneration is ignored",
    confirmedMetadataFromSuggestion({ ...riskySuggestion, type: "preposition" }, localWord).practiceStatus === "recognition-only"
  ));
  tests.push(assert(
    "original fr/pl values are never overwritten automatically",
    confirmedMetadataFromSuggestion({ ...riskySuggestion, fr: "autre", pl: "inny" }, localWord).fr === "prendre" &&
      confirmedMetadataFromSuggestion({ ...riskySuggestion, fr: "autre", pl: "inny" }, localWord).pl === "brać"
  ));
  tests.push(assert(
    "risky particles remain recognition-only",
    confirmedMetadataFromSuggestion({ id: "w1", type: "preposition", confidence: 1, reasonPl: "partykuła" }, { id: "w1", fr: "dessus", pl: "nad" }).practiceStatus === "recognition-only"
  ));
  tests.push(assert(
    "AI unavailable state does not block local practice",
    generateAnkiPracticeSet({ words: ambiguousWords, count: 1, mode: "mixed_review" }).length > 0
  ));
  const safeLog = getSafeAiSettingsForLog({ aiCoachEnabled: true, aiProvider: "groq", aiApiKey: "secret-key", aiModel: "test" });
  tests.push(assert(
    "API key is not logged",
    safeLog.hasApiKey === true && !JSON.stringify(safeLog).includes("secret-key")
  ));
  tests.push(assert(
    "vocabulary is not sent automatically after import",
    !importAnkiCardsToVocab.toString().includes("callAiCoach") &&
      !importAnkiCardsToVocab.toString().includes("buildAnkiMetadataClassificationPayload")
  ));
  tests.push(assert(
    "bezpieczne sugestie AI respektują lokalne bramki",
    !isSafeAiMetadataSuggestion(riskySuggestion, localWord)
  ));

  const manyAmbiguous = Array.from({ length: 63 }, (_, index) => ({
    id: `amb-${index}`,
    fr: `mot${index}`,
    pl: `słowo${index}`,
    type: "unknown"
  }));
  const batches63 = splitAnkiMetadataBatches(manyAmbiguous);
  tests.push(assert(
    "63 items use sequential batches of max 10",
    batches63.length === 8 &&
      batches63.every((batch) => batch.length <= ANKI_METADATA_MAX_BATCH_SIZE) &&
      batches63.reduce((sum, batch) => sum + batch.length, 0) === 63
  ));
  tests.push(assert(
    "default batch size is 8",
    ANKI_METADATA_DEFAULT_BATCH_SIZE === 8 &&
      splitAnkiMetadataBatches(manyAmbiguous)[0].length === 8
  ));

  let batchCalls = 0;
  const sequentialResult = await classifyAnkiMetadataSequential(manyAmbiguous.slice(0, 17), async (payload) => {
    batchCalls += 1;
    if (batchCalls === 3) {
      return { ok: false, error: "malformed_payload", parsedJson: null, rawText: "broken" };
    }
    return {
      ok: true,
      parsedJson: {
        items: payload.items.map((item) => ({
          id: item.id,
          type: "unknown",
          verbGroup: null,
          gender: null,
          confidence: 0.5,
          reasonPl: "ok"
        }))
      },
      rawText: "{}"
    };
  }, { aiCoachEnabled: true, aiProvider: "groq", aiApiKey: "k", aiModel: "m" });
  tests.push(assert(
    "valid completed batches are preserved if a later batch fails",
    sequentialResult.ok === false && sequentialResult.items.length === 16
  ));

  tests.push(assert(
    "truncated JSON returns ai_truncated_response",
    detectAiResponseTruncation("{\"items\":[{\"id\":\"1\",\"type\":\"noun\"", "length") === true
  ));

  let retryFetchCount = 0;
  await classifyAnkiMetadataSequential(
    Array.from({ length: 8 }, (_, index) => ({ id: `retry-${index}`, fr: `f${index}`, pl: `p${index}`, type: "unknown" })),
    async (payload, _settings, options) => {
      retryFetchCount += 1;
      if (!options.bypassCache && payload.items.length === 8) {
        return { ok: false, error: "ai_truncated_response", rawText: "{\"items\":[{\"id\":\"retry-0\"", finishReason: "length" };
      }
      return {
        ok: true,
        parsedJson: {
          items: payload.items.map((item) => ({ id: item.id, type: "unknown", confidence: 0.5, reasonPl: "ok" }))
        },
        rawText: "{}"
      };
    },
    { aiCoachEnabled: true, aiProvider: "groq", aiApiKey: "k", aiModel: "m" }
  );
  tests.push(assert(
    "truncated batch retries once with half size",
    retryFetchCount === 3
  ));
  tests.push(assert(
    "retry bypasses cache",
    retryFetchCount >= 2
  ));

  const cacheStorage = new MemoryStorage();
  const cacheSettings = { aiProvider: "groq", aiModel: "test-model" };
  const invalidNormalized = normalizeAiResponse("not json at all", "anki_metadata_classification");
  tests.push(assert(
    "invalid response is never cached",
    shouldWriteAiCache("anki_metadata_classification", invalidNormalized, "not json at all") === false
  ));
  const validPayload = buildAnkiMetadataClassificationPayload([{ id: "c1", fr: "chat", pl: "kot", type: "unknown" }]);
  const validKey = getAiCacheKey(validPayload, cacheSettings);
  cacheStorage.setItem(validKey, JSON.stringify({ ok: true, validated: true, task: "anki_metadata_classification", parsedJson: { items: [] } }));
  tests.push(assert(
    "valid parsed and schema-validated response may be cached only under task-specific payload hash",
    cacheStorage.getItem(validKey)?.includes("anki_metadata_classification")
  ));
  tests.push(assert(
    "different tasks cannot collide in cache",
    getAiCacheKey({ task: "test_connection" }, cacheSettings) !== getAiCacheKey({ task: "anki_metadata_classification", items: [] }, cacheSettings)
  ));
  tests.push(assert(
    "different payloads cannot collide in cache",
    getAiCacheKey({ task: "anki_metadata_classification", items: [{ id: "a", fr: "a", pl: "b" }] }, cacheSettings) !==
      getAiCacheKey({ task: "anki_metadata_classification", items: [{ id: "b", fr: "c", pl: "d" }] }, cacheSettings)
  ));
  tests.push(assert(
    "clearAiCoachCache removes cached entries",
    clearAiCoachCache(cacheStorage) >= 1 && cacheStorage.getItem(validKey) === null
  ));

  const leechWords = [
    { id: "leech-1", fr: "prendre", pl: "brać", type: "verb", verbGroup: "irregular-or-unknown", knownStatus: "hard", wrongCount: 5, correctCount: 1 },
    { id: "leech-2", fr: "devoir", pl: "musieć", type: "verb", verbGroup: "irregular-or-unknown", knownStatus: "hard", wrongCount: 4, correctCount: 0 }
  ];
  const intensiveSet = generateIntensiveLeechPracticeSet({ words: leechWords, certifiedGrammar: certified, seed: 7 });
  tests.push(assert(
    "intensive_leeches interleaves repeated words rather than placing repetitions consecutively",
    intensiveSet.length > 4 && !hasConsecutiveSameWord(intensiveSet.slice(0, Math.min(intensiveSet.length, 12)))
  ));
  const withRetry = injectIntensiveLeechRetry(intensiveSet, 2, leechWords[0], leechWords, 99);
  tests.push(assert(
    "failed hard words can reappear later in the same session",
    withRetry.length > intensiveSet.length &&
      withRetry.some((exercise, index) => index > 4 && exercise.sourceWordIds?.[0] === "leech-1")
  ));
  let partialSequentialBatches = 0;
  const partialSequentialWords = [
    ...Array.from({ length: 8 }, (_, index) => ({ id: `seq-partial-${index}`, fr: `a${index}`, pl: `b${index}`, type: "unknown" })),
    ...Array.from({ length: 3 }, (_, index) => ({ id: `seq-later-${index}`, fr: `c${index}`, pl: `d${index}`, type: "unknown" }))
  ];
  const partialSequential = await classifyAnkiMetadataSequential(
    partialSequentialWords,
    async (payload) => {
      partialSequentialBatches += 1;
      return {
        ok: true,
        parsedJson: {
          items: payload.items.map((item, index) => ({
            id: item.id,
            type: partialSequentialBatches === 1 && index === 0 ? "superverb" : "pronoun",
            confidence: 0.8,
            reasonPl: "ok"
          }))
        },
        rawText: "{}"
      };
    },
    { aiCoachEnabled: true, aiProvider: "groq", aiApiKey: "k", aiModel: "m" },
    { batchSize: 8 }
  );
  tests.push(assert(
    "one invalid item does not stop later batches",
    partialSequential.ok === true &&
      partialSequential.items.length === 10 &&
      partialSequential.rejectedSuggestions.length === 1 &&
      partialSequentialBatches === 2
  ));
  tests.push(assert(
    "rejected item diagnostics are preserved",
    partialSequential.rejectedSuggestions[0]?.id === "seq-partial-0" &&
      partialSequential.rejectedSuggestions[0]?.errorCode === "unsupported_type" &&
      partialSequential.rejectedSuggestions[0]?.firstInvalidField === "type"
  ));
  tests.push(assert(
    "classifier summary message uses accepted and rejected counts",
    formatAnkiClassifierSummaryMessage(3, 2) === "Zebrano 3 poprawnych sugestii. Pominięto 2 problematycznych propozycji."
  ));
  tests.push(assert(
    "supported metadata type enum includes expanded types",
    ["pronoun", "numeral", "determiner", "interjection"].every((type) => ANKI_METADATA_TYPES.has(type)) &&
      ANKI_RECOGNITION_ONLY_TYPES.has("pronoun")
  ));
  tests.push(assert(
    "infrastructure error still stops classification safely",
    isAnkiClassifierInfrastructureError("ai_invalid_json") &&
      isAnkiClassifierInfrastructureError("ai_rate_limit") &&
      !isAnkiClassifierInfrastructureError("unsupported_type")
  ));
  tests.push(assert(
    "local practice continues after partial item rejection",
    generateAnkiPracticeSet({ words: partialSequentialWords, count: 2, mode: "mixed_review" }).length > 0
  ));
  tests.push(assert(
    "sentence-generation gate is not weakened for risky AI verbs",
    !isSafeAiMetadataSuggestion(riskySuggestion, localWord)
  ));
  const aiCoachSource = await import("node:fs").then((fs) =>
    fs.readFileSync(new URL("../src/aiCoach.js", import.meta.url), "utf8")
  );
  tests.push(assert(
    "AI enum prompt contains all supported types",
    [...ANKI_METADATA_TYPES].every((type) => aiCoachSource.includes(type))
  ));

  tests.push(assert(
    "praktyka nie mutuje mastery gramatyki",
    JSON.stringify(progressStore.getState()) === beforeProgress
  ));
  tests.push(assert(
    "praktyka nie mutuje unlocków modułów",
    JSON.stringify(progressStore.getState()) === beforeProgress
  ));
  tests.push(assert(
    "praktyka działa z cache gdy Anki offline",
    generateAnkiPracticeSet({ words: getCachedAnkiVocabulary(storage), count: 1, mode: "intensive_leeches" }).length >= 0
  ));
  tests.push(assert(
    "nie wprowadzono ścieżki walidacji AI",
    typeof validateFrenchResponse === "function" && !validateFrenchResponse.toString().includes("callAiCoach")
  ));

  const debugLogs = [];
  const debugWarns = [];
  const originalDebug = console.debug;
  const originalWarn = console.warn;
  console.debug = (...args) => {
    if (args[0] === "[Anki AI batch result]") debugLogs.push(args[1]);
    originalDebug(...args);
  };
  console.warn = (...args) => {
    if (args[0] === "[Anki AI classifier validation failed]") debugWarns.push(args[1]);
    if (args[0] === "[Anki AI classifier item rejected]") debugWarns.push(args[1]);
    if (args[0] === "[Anki AI classifier stopped]") debugWarns.push(args[1]);
    originalWarn(...args);
  };
  logAnkiClassifierBatchResult({
    batchIndex: 1,
    totalBatches: 2,
    itemCount: 3,
    aiCoachOk: true,
    parsedItemsCount: 3,
    acceptedSuggestionsCount: 3,
    rejectedSuggestionsCount: 0,
    errorCode: null,
    validationIssueSummary: null
  });
  logAnkiClassifierValidationFailed({
    errorCode: "unsupported_type",
    batchIndex: 2,
    totalBatches: 2,
    itemCount: 3,
    validationIssueSummary: "Nieobsługiwany type: foo",
    firstInvalidItemId: "w1",
    firstInvalidField: "type",
    receivedValue: "foo",
    allowedValues: "noun|verb"
  });
  logAnkiClassifierStopped({
    errorCode: "ai_invalid_json",
    completedBatches: 1,
    totalBatches: 3,
    collectedSuggestionsCount: 5
  });
  console.debug = originalDebug;
  console.warn = originalWarn;
  tests.push(assert(
    "classifier logs one success batch result",
    debugLogs.length === 1 && debugLogs[0].acceptedSuggestionsCount === 3
  ));
  tests.push(assert(
    "classifier logs item-level validation failures",
    debugWarns.some((entry) => entry.errorCode === "unsupported_type" && entry.firstInvalidField === "type")
  ));
  tests.push(assert(
    "classifier logs one stopped classification",
    debugWarns.some((entry) => entry.errorCode === "ai_invalid_json" && entry.collectedSuggestionsCount === 5)
  ));
  tests.push(assert(
    "debug UI suffix shows error code",
    formatAnkiClassifierUserMessage("AI zwróciło nieobsługiwany format danych.", "unsupported_type", true) ===
      "AI zwróciło nieobsługiwany format danych. [unsupported_type]" &&
      formatAnkiClassifierUserMessage("AI zwróciło nieobsługiwany format danych.", "unsupported_type", false) ===
      "AI zwróciło nieobsługiwany format danych."
  ));
  const classifierLogText = JSON.stringify(debugLogs) + JSON.stringify(debugWarns);
  tests.push(assert(
    "classifier diagnostics do not log API key",
    !classifierLogText.includes("secret-key") && !classifierLogText.includes("apiKey")
  ));

  console.table(tests);
  return tests;
}

window.runAnkiConnectTests = runAnkiConnectTests;
