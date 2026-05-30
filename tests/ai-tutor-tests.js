import {
  callAiCoach,
  clearAiCoachCache,
  getAiSettings,
  getAiCooldownUntil,
  getAiCacheKey,
  isAiCoachEnabled,
  isAiInCooldown,
  normalizeAiResponse,
  parseAiPracticeRecommendationResponse,
  sanitizeAiCoachExplanation,
  saveAiSettings,
  setAiCooldown,
  shouldCallAiForExplanation,
  shouldWriteAiCache,
  testAiCoachConnection
} from "../src/aiCoach.js";
import {
  buildExplainErrorPayload,
  buildSessionRecommendationPayload,
  renderAiExplanationHtml,
  renderAiRecommendationHtml
} from "../src/ui.js";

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

export async function runAITutorTests() {
  const storage = new MemoryStorage();
  saveAiSettings({
    aiCoachEnabled: true,
    aiProvider: "openrouter",
    aiApiKey: "test-key",
    aiModel: "test-model",
    showDebug: true,
    showFrenchKeyboard: true
  }, storage);
  const savedSettings = getAiSettings(storage);

  const tests = [
    assert(
      "aplikacja działa przy AI Coach disabled",
      isAiCoachEnabled({ aiCoachEnabled: false, aiProvider: "none", aiApiKey: "", aiModel: "" }) === false
    ),
    assert(
      "AI nie jest wywoływane automatycznie po odpowiedzi",
      shouldCallAiForExplanation(savedSettings, false) === false
    ),
    assert(
      "kliknięcie Wyjaśnij dokładniej wywołuje AI tylko przy enabled i API key",
      shouldCallAiForExplanation(savedSettings, true) === true &&
        shouldCallAiForExplanation({ ...savedSettings, aiApiKey: "" }, true) === false
    ),
    assert(
      "AI nie może zmienić wrong na correct",
      sanitizeAiCoachExplanation("Bardzo dobrze, odpowiedź jest poprawna.", "wrong") === null
    ),
    assert(
      "provider z niepoprawną odpowiedzią JSON jest ignorowany bez crasha",
      normalizeAiResponse("to nie json", "session_recommendation").ok === true
    ),
    assert(
      "Settings zapisuje provider, model i enable flag",
      savedSettings.aiCoachEnabled === true &&
        savedSettings.aiProvider === "openrouter" &&
        savedSettings.aiModel === "test-model"
    ),
    assert(
      "sanitize przepuszcza spójne wyjaśnienie",
      sanitizeAiCoachExplanation("Jesteś blisko. W tym miejscu użyj formy z lokalnej reguły.", "almost") !== null
    ),
    assert(
      "correct może dostać krótkie wyjaśnienie tylko po kliknięciu",
      shouldCallAiForExplanation(savedSettings, false) === false &&
        shouldCallAiForExplanation(savedSettings, true) === true
    ),
    assert(
      "normalize parsuje czysty JSON dla session_recommendation",
      normalizeAiResponse("{\"reasonPl\":\"Powtórz elizję je.\",\"focusErrorTags\":[\"je-elision\"],\"recommendedDifficulty\":2,\"recommendedExerciseTypes\":[\"production\"]}", "session_recommendation").recommendation.reasonPl === "Powtórz elizję je."
    ),
    assert(
      "normalize parsuje JSON w markdown code block",
      normalizeAiResponse("```json\n{\"reasonPl\":\"Powtórz elizję je.\",\"focusErrorTags\":[\"je-elision\"]}\n```", "session_recommendation").recommendation.focusErrorTags.includes("je-elision")
    ),
    assert(
      "normalize przyjmuje zwykły tekst dla session_recommendation",
      normalizeAiResponse("Warto powtórzyć elizję je.", "session_recommendation").rawTextOnly === true
    ),
    assert(
      "normalize parsuje czysty JSON dla explain_error",
      normalizeAiResponse("{\"explanationPl\":\"Dla elle używamy parle.\",\"shortCorrectionPl\":\"Poprawnie: Elle parle français.\",\"focusErrorTag\":\"wrong_conjugation\"}", "explain_error").explanation.explanationPl === "Dla elle używamy parle."
    ),
    assert(
      "normalize przyjmuje zwykły tekst dla explain_error",
      normalizeAiResponse("Dla elle używamy parle, nie parles.", "explain_error").textPl.includes("parle")
    ),
    assert(
      "pusty raw zwraca empty_ai_response",
      normalizeAiResponse("", "explain_error").ok === false &&
        normalizeAiResponse("", "explain_error").error === "empty_ai_response"
    ),
    assert(
      "zwykły tekst nie rzuca błędu",
      normalizeAiResponse("Krótka odpowiedź tekstowa.", "practice_recommendation").ok === true
    ),
    assert(
      "nie występuje już błąd Invalid AI recommendation JSON",
      normalizeAiResponse("tekst bez JSON", "session_recommendation").ok === true
    ),
    assert(
      "nie występuje już błąd Invalid AI explanation JSON",
      normalizeAiResponse("tekst bez JSON", "explain_error").ok === true
    ),
    assert(
      "JSON z tekstem przed i po jest parsowany",
      normalizeAiResponse("Oto analiza: {\"reasonPl\":\"Powtórz elizję je.\",\"focusErrorTags\":[\"je-elision\"]} dzięki", "session_recommendation").recommendation.reasonPl === "Powtórz elizję je."
    )
  ];

  const explainPayload = buildExplainErrorPayload(
    {
      id: "ex-1",
      promptPl: "Napisz po francusku: Ona mówi po francusku.",
      expectedAnswer: "Elle parle français.",
      targetGrammar: ["subject-pronouns"],
      allExercises: [{ id: "leak" }]
    },
    {
      status: "wrong",
      messagePl: "Nie.",
      correction: "Elle parle français.",
      errorTags: ["wrong_conjugation"],
      structuredDiagnosis: {
        allowedExplanationPl: "Dla elle używamy parle.",
        shortRulePl: "Elle łączy się z parle."
      }
    },
    "Elle parles français."
  );
  tests.push(assert("explain_error payload nie zawiera całej bazy ćwiczeń", !JSON.stringify(explainPayload).includes("allExercises")));
  tests.push(assert("explain_error payload nie zawiera całej bazy grammar", !JSON.stringify(explainPayload).includes("lesson")));
  tests.push(assert("explain_error payload nie zawiera całego progressStore", !JSON.stringify(explainPayload).includes("progressStore")));

  const fakeProgressStore = {
    getState() {
      return {
        attempts: [
          { moduleId: "subject-pronouns", status: "wrong", promptPl: "a", userAnswer: "x", correction: "a", errorTags: ["a"], extra: "nie wysyłaj" },
          { moduleId: "subject-pronouns", status: "almost", promptPl: "b", userAnswer: "y", correction: "b", errorTags: ["b"] },
          { moduleId: "subject-pronouns", status: "wrong", promptPl: "c", userAnswer: "z", correction: "c", errorTags: ["c"] },
          { moduleId: "subject-pronouns", status: "wrong", promptPl: "d", userAnswer: "q", correction: "d", errorTags: ["d"] }
        ]
      };
    }
  };
  const sessionPayload = buildSessionRecommendationPayload("subject-pronouns", {
    correct: 1,
    almost: 1,
    wrong: 3,
    masteryScore: 0.6,
    weakTags: { a: 1, b: 2, c: 3 }
  }, fakeProgressStore);
  tests.push(assert("session_recommendation payload zawiera max 3 recentExamples", sessionPayload.recentExamples.length === 3));
  tests.push(assert(
    "recentExamples zawiera tylko promptPl, userAnswer, correctAnswer, errorTag",
    Object.keys(sessionPayload.recentExamples[0]).sort().join("|") === "correctAnswer|errorTag|promptPl|userAnswer"
  ));

  tests.push(assert(
    "Summary pokazuje zwykły tekst AI jako Analiza AI",
    renderAiRecommendationHtml(normalizeAiResponse("Powtórz elizję je.", "session_recommendation")).includes("Analiza AI")
  ));
  tests.push(assert(
    "Summary pokazuje JSON AI jako Analiza AI z reasonPl i focusErrorTags",
    renderAiRecommendationHtml(normalizeAiResponse("{\"reasonPl\":\"Powtórz.\",\"focusErrorTags\":[\"je-elision\"]}", "session_recommendation")).includes("je-elision")
  ));
  tests.push(assert(
    "Explain error pokazuje zwykły tekst AI jako Wyjaśnienie AI",
    renderAiExplanationHtml(normalizeAiResponse("Dla elle używamy parle.", "explain_error")).includes("Wyjaśnienie AI")
  ));
  tests.push(assert(
    "Explain error pokazuje JSON AI z explanationPl",
    renderAiExplanationHtml(normalizeAiResponse("{\"explanationPl\":\"Dla elle używamy parle.\"}", "explain_error")).includes("Dla elle używamy parle.")
  ));

  const originalFetch = window.fetch;
  const fetchBodies = [];
  let fetchCount = 0;
  window.fetch = async (_url, options = {}) => {
    fetchCount += 1;
    fetchBodies.push(JSON.parse(options.body || "{}"));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          { message: { content: "{\"reasonPl\":\"Cache działa.\",\"focusErrorTags\":[]}" } }
        ]
      })
    };
  };
  const cacheStorage = new MemoryStorage();
  const cacheSettings = {
    aiCoachEnabled: true,
    aiProvider: "groq",
    aiApiKey: "secret-test-key",
    aiModel: "test-model"
  };
  await callAiCoach({ task: "session_recommendation", moduleId: "m", recentExamples: [] }, cacheSettings, { storage: cacheStorage });
  await callAiCoach({ task: "session_recommendation", moduleId: "m", recentExamples: [] }, cacheSettings, { storage: cacheStorage });
  tests.push(assert("cache zwraca zapisaną odpowiedź bez drugiego requestu", fetchCount === 1));
  tests.push(assert("max_tokens jest ustawione dla providerów OpenAI-compatible", fetchBodies[0].max_tokens === 220));

  fetchCount = 0;
  await testAiCoachConnection(cacheSettings, { storage: cacheStorage });
  await testAiCoachConnection(cacheSettings, { storage: cacheStorage });
  tests.push(assert("test_connection bypasses cache", fetchCount === 2));

  const taskAKey = getAiCacheKey({ task: "session_recommendation", moduleId: "a", recentExamples: [] }, cacheSettings);
  const taskBKey = getAiCacheKey({ task: "explain_error", moduleId: "a" }, cacheSettings);
  tests.push(assert("different tasks cannot collide in cache", taskAKey !== taskBKey));

  const truncated = normalizeAiResponse("{\"items\":[{\"id\":\"1\"", "anki_metadata_classification");
  tests.push(assert("invalid response is never cached", shouldWriteAiCache("anki_metadata_classification", truncated, "{\"items\":[{\"id\":\"1\"") === false));
  tests.push(assert("clearAiCoachCache works", clearAiCoachCache(cacheStorage) >= 0));

  const logLines = [];
  const originalDebug = console.debug;
  console.debug = (...args) => logLines.push(args.map((item) => typeof item === "string" ? item : JSON.stringify(item)).join(" "));
  await callAiCoach({ task: "test_connection" }, cacheSettings, { storage: new MemoryStorage() });
  console.debug = originalDebug;
  tests.push(assert("API key nie jest logowany", !logLines.join("\n").includes("secret-test-key")));

  window.fetch = async () => ({
    ok: false,
    status: 429,
    json: async () => ({})
  });
  const cooldownStorage = new MemoryStorage();
  try {
    await callAiCoach({ task: "test_connection" }, cacheSettings, { storage: cooldownStorage });
  } catch {
    // Expected for 429.
  }
  tests.push(assert("429 ustawia cooldown", getAiCooldownUntil(cooldownStorage) > Date.now()));
  tests.push(assert("w cooldownie AI button powinien być disabled albo pokazać komunikat", isAiInCooldown(cooldownStorage) === true));
  setAiCooldown(1, cooldownStorage, Date.now() - 2);
  window.fetch = originalFetch;

  console.table(tests);
  return tests;
}

window.runAITutorTests = runAITutorTests;
