import {
  ANKI_ATTEMPTS_STORAGE_KEY,
  ANKI_VOCAB_STORAGE_KEY,
  ankiRequest,
  cleanAnkiField,
  deleteCachedAnkiWord,
  generateAnkiPracticeSet,
  getCachedAnkiVocabulary,
  importAnkiCardsToVocab,
  inferAnkiVocabularyMetadata,
  recordAnkiPracticeAttempt,
  testAnkiConnection,
  updateCachedAnkiWord
} from "../src/ankiConnect.js";
import { ProgressStore } from "../src/progressStore.js";
import { validateFrenchResponse } from "../src/validator.js";
import { UI } from "../src/ui.js";

class MemoryStorage {
  constructor() {
    this.data = new Map();
  }

  getItem(key) {
    return this.data.get(key) ?? null;
  }

  setItem(key, value) {
    this.data.set(key, String(value));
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
    "nieznane pojedyncze słowo pozostaje incomplete",
    inferAnkiVocabularyMetadata("bonjour").incomplete === true
  ));
  tests.push(assert(
    "zdanie przykładowe z karty jest czyszczone i cache'owane",
    cached.find((word) => word.ankiCardId === 4)?.exampleFr === "J’attends le bus."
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

  console.table(tests);
  return tests;
}

window.runAnkiConnectTests = runAnkiConnectTests;
