const SETTINGS_KEY = "frenchHubV2.settings";
const COOLDOWN_KEY = "frenchHubV2.aiCoachCooldownUntil";
const CACHE_PREFIX = "aiCoachCache:v1";

export const DEFAULT_SETTINGS = {
  aiCoachEnabled: false,
  aiProvider: "none",
  aiApiKey: "",
  aiModel: "",
  showDebug: false,
  showFrenchKeyboard: true,
  showLexicalSupport: true
};

class AiCoachRequestError extends Error {
  constructor(message, status = null) {
    super(message);
    this.name = "AiCoachRequestError";
    this.status = status;
  }
}

function readSettingsObject(storage) {
  try {
    return JSON.parse(storage.getItem(SETTINGS_KEY) || "{}");
  } catch {
    return {};
  }
}

export function getAiSettings(storage = window.localStorage) {
  const stored = readSettingsObject(storage);
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    aiCoachEnabled: stored.aiCoachEnabled ?? false,
    aiProvider: stored.aiProvider || "none",
    aiApiKey: stored.aiApiKey || "",
    aiModel: stored.aiModel || ""
  };
}

export function saveAiSettings(settings, storage = window.localStorage) {
  const nextSettings = {
    ...DEFAULT_SETTINGS,
    ...settings,
    aiProvider: settings.aiProvider || "none",
    aiApiKey: settings.aiApiKey || "",
    aiModel: settings.aiModel || ""
  };
  storage.setItem(SETTINGS_KEY, JSON.stringify(nextSettings));
}

export function getSafeAiSettingsForLog(settings = getAiSettings()) {
  return {
    enabled: Boolean(settings.aiCoachEnabled),
    provider: settings.aiProvider || "none",
    hasApiKey: Boolean(settings.aiApiKey),
    model: settings.aiModel || ""
  };
}

export function isAiCoachEnabled(settings = getAiSettings()) {
  return Boolean(
    settings.aiCoachEnabled &&
    settings.aiProvider &&
    settings.aiProvider !== "none" &&
    settings.aiApiKey &&
    settings.aiModel
  );
}

export function shouldCallAiForExplanation(settings = getAiSettings(), userRequested = false) {
  return Boolean(userRequested && isAiCoachEnabled(settings) && !isAiInCooldown());
}

export function getAiCooldownUntil(storage = window.localStorage) {
  return Number(storage.getItem(COOLDOWN_KEY) || 0);
}

export function isAiInCooldown(storage = window.localStorage, now = Date.now()) {
  return getAiCooldownUntil(storage) > now;
}

export function setAiCooldown(milliseconds = 60000, storage = window.localStorage, now = Date.now()) {
  const until = now + milliseconds;
  storage.setItem(COOLDOWN_KEY, String(until));
  return until;
}

function responseShell(task, overrides = {}) {
  return {
    ok: true,
    task,
    rawText: "",
    parsedJson: null,
    textPl: "",
    explanation: null,
    recommendation: null,
    rawTextOnly: false,
    cached: false,
    ...overrides
  };
}

function isUsefulAiObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return [
    "reasonPl",
    "explanationPl",
    "textPl",
    "focusErrorTags",
    "recommendedDifficulty",
    "recommendedExerciseTypes",
    "shortCorrectionPl",
    "focusErrorTag"
  ].some((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function parseJsonOrNull(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function stripMarkdownFence(text) {
  const match = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return match ? match[1].trim() : null;
}

function extractJsonFromText(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return null;
  const direct = parseJsonOrNull(trimmed);
  if (direct) return direct;
  const fenced = stripMarkdownFence(trimmed);
  if (fenced) {
    const parsedFence = parseJsonOrNull(fenced);
    if (parsedFence) return parsedFence;
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return parseJsonOrNull(trimmed.slice(firstBrace, lastBrace + 1));
  }
  return null;
}

function textFromParsedJson(parsedJson) {
  return parsedJson?.explanationPl ||
    parsedJson?.reasonPl ||
    parsedJson?.textPl ||
    parsedJson?.shortCorrectionPl ||
    "";
}

function explanationFromParsedJson(parsedJson) {
  if (!parsedJson) return null;
  return {
    explanationPl: parsedJson.explanationPl || parsedJson.textPl || "",
    shortCorrectionPl: parsedJson.shortCorrectionPl || "",
    focusErrorTag: parsedJson.focusErrorTag || ""
  };
}

function recommendationFromParsedJson(parsedJson) {
  if (!parsedJson) return null;
  return {
    focusErrorTags: Array.isArray(parsedJson.focusErrorTags) ? parsedJson.focusErrorTags : [],
    recommendedDifficulty: parsedJson.recommendedDifficulty ?? null,
    recommendedExerciseTypes: Array.isArray(parsedJson.recommendedExerciseTypes) ? parsedJson.recommendedExerciseTypes : [],
    reasonPl: parsedJson.reasonPl || parsedJson.textPl || ""
  };
}

export function normalizeAiResponse(raw, task) {
  if (raw === null || raw === undefined || raw === "") {
    return {
      ok: false,
      task,
      error: "empty_ai_response",
      rawText: "",
      parsedJson: null,
      textPl: "",
      explanation: null,
      recommendation: null,
      rawTextOnly: false
    };
  }

  if (typeof raw === "object") {
    if (!isUsefulAiObject(raw)) {
      return responseShell(task, {
        rawText: JSON.stringify(raw),
        parsedJson: raw,
        textPl: raw.textPl || raw.reasonPl || raw.explanationPl || "",
        rawTextOnly: false
      });
    }
    return responseShell(task, {
      rawText: JSON.stringify(raw),
      parsedJson: raw,
      textPl: textFromParsedJson(raw),
      explanation: task === "explain_error" || task === "explain_attempt" ? explanationFromParsedJson(raw) : null,
      recommendation: task === "session_recommendation" || task === "practice_recommendation" ? recommendationFromParsedJson(raw) : null,
      rawTextOnly: false
    });
  }

  const rawText = String(raw).trim();
  if (!rawText) return normalizeAiResponse("", task);
  const parsedJson = extractJsonFromText(rawText);
  if (parsedJson) {
    return responseShell(task, {
      rawText,
      parsedJson,
      textPl: textFromParsedJson(parsedJson) || rawText,
      explanation: task === "explain_error" || task === "explain_attempt" ? explanationFromParsedJson(parsedJson) : null,
      recommendation: task === "session_recommendation" || task === "practice_recommendation" ? recommendationFromParsedJson(parsedJson) : null,
      rawTextOnly: false
    });
  }

  return responseShell(task, {
    rawText,
    parsedJson: null,
    textPl: rawText,
    explanation: null,
    recommendation: null,
    rawTextOnly: true
  });
}

function maxTokensForTask(task) {
  if (task === "test_connection") return 40;
  if (task === "anki_metadata_classification") return 1200;
  if (task === "session_recommendation" || task === "practice_recommendation") return 220;
  return 180;
}

function buildMessages(payload) {
  if (payload.task === "test_connection") {
    return {
      system: "Odpowiedz jednym krótkim zdaniem po polsku: AI Coach działa.",
      user: JSON.stringify({ task: "test_connection" })
    };
  }
  if (payload.task === "session_recommendation" || payload.task === "practice_recommendation") {
    return {
      system: [
        "Jesteś krótkim polskim coachem francuskiego A0/A1.",
        "Na podstawie statystyk sesji wskaż, co powtórzyć i jaki typ ćwiczeń zrobić dalej.",
        "Maksymalnie 5 zdań. Bez wykładów.",
        "Zwróć najlepiej JSON bez markdown:",
        "{\"focusErrorTags\":[],\"recommendedDifficulty\":1,\"recommendedExerciseTypes\":[],\"reasonPl\":\"\"}",
        "Jeśli nie możesz, odpowiedz krótkim tekstem po polsku."
      ].join("\n"),
      user: JSON.stringify(payload, null, 2)
    };
  }
  if (payload.task === "anki_metadata_classification") {
    return {
      system: [
        "Klasyfikujesz metadane słówek francusko-polskich dla lokalnej aplikacji nauki.",
        "Lokalny walidator jest jedynym źródłem prawdy — Twoja odpowiedź jest tylko sugestią.",
        "Zwróć WYŁĄCZNIE poprawny JSON bez markdown:",
        "{\"items\":[{\"id\":\"\",\"fr\":\"\",\"type\":\"unknown|noun|verb|adjective|adverb|preposition|conjunction|expression\",\"verbGroup\":null|\"er\"|\"irregular-or-unknown\",\"gender\":null|\"m\"|\"f\",\"plural\":null,\"adjectiveForms\":null,\"lemma\":\"\",\"suggestedTags\":[],\"confidence\":0.0,\"safeForSentenceGeneration\":false,\"reasonPl\":\"\"}]}",
        "Dla nieregularnych czasowników używaj verbGroup: irregular-or-unknown.",
        "safeForSentenceGeneration=true tylko dla regularnych -er lub rzeczowników z jednoznacznym rodzajnikiem.",
        "Nie wymyślaj id spoza listy items w danych użytkownika."
      ].join("\n"),
      user: JSON.stringify(payload, null, 2)
    };
  }
  return {
    system: [
      "Jesteś krótkim polskim coachem francuskiego A0/A1.",
      "Lokalny walidator jest jedynym i ostatecznym źródłem prawdy.",
      "Nie oceniaj poprawności od zera ani jej nie kwestionuj.",
      "Wyjaśnij krótko błąd na podstawie podanej diagnozy.",
      "BARDZO WAŻNE: Jeśli status walidacji lub diagnozy to 'almost' (literówka/błąd ortograficzny), wyjaśnij błąd WYŁĄCZNIE jako literówkę, błąd ortograficzny, brakujący akcent lub drobne potknięcie w pisowni. Pod żadnym pozorem nie wymyślaj ani nie dorabiaj do tego błędnych reguł gramatycznych ani nie sugeruj, że cała struktura jest zła.",
      "Maksymalnie 5 zdań. Bez wykładów.",
      "Zwróć najlepiej JSON bez markdown:",
      "{\"explanationPl\":\"\",\"shortCorrectionPl\":\"\",\"focusErrorTag\":\"\"}",
      "Jeśli nie możesz, odpowiedz krótkim tekstem po polsku."
    ].join("\n"),
    user: JSON.stringify(payload, null, 2)
  };
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function hashPayloadWithoutApiKey(payload) {
  const text = stableStringify(payload);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function getAiCacheKey(payload, settings = getAiSettings()) {
  return `${CACHE_PREFIX}:${settings.aiProvider}:${settings.aiModel}:${payload.task}:${hashPayloadWithoutApiKey(payload)}`;
}

function readCachedResponse(cacheKey, storage) {
  try {
    const value = storage.getItem(cacheKey);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
}

function writeCachedResponse(cacheKey, normalized, storage) {
  try {
    storage.setItem(cacheKey, JSON.stringify(normalized));
  } catch {
    // Cache is an optimization; quota errors should never break learning.
  }
}

function extractRawContent(providerPayload) {
  if (typeof providerPayload === "string") return providerPayload;
  if (!providerPayload) return "";
  return providerPayload.choices?.[0]?.message?.content?.trim() ||
    providerPayload.candidates?.[0]?.content?.parts?.map((part) => part.text).join("").trim() ||
    providerPayload.text ||
    providerPayload.response ||
    "";
}

async function parseProviderResponse(response) {
  if (response.status === 429) throw new AiCoachRequestError("rate_limit", 429);
  if (response.status === 401 || response.status === 403) throw new AiCoachRequestError("auth_error", response.status);
  if (!response.ok) throw new AiCoachRequestError("provider_error", response.status);
  return response.json();
}

async function callOpenAiCompatible(url, payload, settings) {
  const messages = buildMessages(payload);
  const maxTokens = maxTokensForTask(payload.task);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.aiApiKey}`
    },
    body: JSON.stringify({
      model: settings.aiModel,
      temperature: 0.2,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: messages.system },
        { role: "user", content: messages.user }
      ]
    })
  });
  return extractRawContent(await parseProviderResponse(response));
}

export async function callOpenRouter(payload, settings) {
  return callOpenAiCompatible("https://openrouter.ai/api/v1/chat/completions", payload, settings);
}

export async function callGroq(payload, settings) {
  return callOpenAiCompatible("https://api.groq.com/openai/v1/chat/completions", payload, settings);
}

export async function callGemini(payload, settings) {
  const messages = buildMessages(payload);
  const model = encodeURIComponent(settings.aiModel);
  const key = encodeURIComponent(settings.aiApiKey);
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: `${messages.system}\n\nDANE:\n${messages.user}` }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: maxTokensForTask(payload.task)
      }
    })
  });
  return extractRawContent(await parseProviderResponse(response));
}

async function providerRequest(payload, settings) {
  if (settings.aiProvider === "openrouter") return callOpenRouter(payload, settings);
  if (settings.aiProvider === "gemini") return callGemini(payload, settings);
  if (settings.aiProvider === "groq") return callGroq(payload, settings);
  throw new AiCoachRequestError("provider_disabled");
}

export async function callAiCoach(payload, settings = getAiSettings(), options = {}) {
  const storage = options.storage || window.localStorage;
  const providerSettings = { ...getAiSettings(storage), ...settings };
  console.debug("[AI Coach settings]", getSafeAiSettingsForLog(providerSettings));
  console.debug("[AI Coach task]", payload.task);
  console.debug("[AI Coach token-saving payload]", {
    task: payload.task,
    approxChars: JSON.stringify(payload).length,
    provider: providerSettings.aiProvider,
    model: providerSettings.aiModel
  });

  if (!isAiCoachEnabled(providerSettings)) {
    return normalizeAiResponse("", payload.task);
  }
  if (isAiInCooldown(storage)) {
    return {
      ...normalizeAiResponse("", payload.task),
      error: "ai_cooldown",
      cooldownUntil: getAiCooldownUntil(storage)
    };
  }

  const cacheKey = getAiCacheKey(payload, providerSettings);
  const cached = readCachedResponse(cacheKey, storage);
  if (cached) {
    console.debug("[AI Coach] using cached response");
    return { ...cached, cached: true };
  }

  try {
    const raw = await providerRequest(payload, providerSettings);
    console.debug("[AI Coach raw response]", raw);
    const normalized = normalizeAiResponse(raw, payload.task);
    console.debug("[AI Coach normalized response]", normalized);
    if (!normalized.ok) return normalized;
    writeCachedResponse(cacheKey, normalized, storage);
    return normalized;
  } catch (error) {
    if (error?.status === 429) setAiCooldown(60000, storage);
    throw error;
  }
}

export async function testAiCoachConnection(settings = getAiSettings()) {
  return callAiCoach({ task: "test_connection" }, settings);
}

function normalizeForSafety(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function sanitizeAiCoachExplanation(aiText, validatorStatus) {
  const text = normalizeForSafety(aiText);
  if (!text || text.length > 1200) return null;
  const contradictionPhrases = [
    "walidator sie myli",
    "odpowiedz jest poprawna",
    "wszystko dobrze",
    "bardzo dobrze",
    "swietnie",
    "poprawnie"
  ];
  if ((validatorStatus === "wrong" || validatorStatus === "almost") && contradictionPhrases.some((phrase) => text.includes(phrase))) {
    return null;
  }
  return aiText.trim();
}

export function parseAiPracticeRecommendationResponse(text) {
  const normalized = normalizeAiResponse(text, "session_recommendation");
  return normalized.recommendation;
}
