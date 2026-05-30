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
  if (task === "anki_metadata_classification") return 600;
  if (task === "session_recommendation" || task === "practice_recommendation") return 220;
  return 180;
}

const TASKS_BYPASS_CACHE_READ = new Set(["test_connection"]);
const TASKS_BYPASS_CACHE_WRITE = new Set(["test_connection", "anki_metadata_classification"]);
const JSON_REQUIRED_TASKS = new Set(["anki_metadata_classification"]);

export function isBalancedJsonStructure(text) {
  const source = String(text || "");
  let depth = 0;
  let inString = false;
  let escape = false;
  for (const char of source) {
    if (escape) {
      escape = false;
      continue;
    }
    if (char === "\\" && inString) {
      escape = true;
      continue;
    }
    if (char === "\"") {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === "{" || char === "[") depth += 1;
    if (char === "}" || char === "]") depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0 && !inString;
}

export function detectAiResponseTruncation(rawText, finishReason = null) {
  const text = String(rawText || "").trim();
  if (!text) return false;
  if (finishReason === "length" || finishReason === "max_tokens") return true;
  if (!text.includes("{")) return false;
  if (parseJsonOrNull(text)) return false;
  if (extractJsonFromText(text)) return false;
  return !isBalancedJsonStructure(text);
}

function shouldReadAiCache(task, options = {}) {
  if (options.bypassCache) return false;
  if (TASKS_BYPASS_CACHE_READ.has(task)) return false;
  return true;
}

export function shouldWriteAiCache(task, normalized, rawText, options = {}) {
  if (options.bypassCache) return false;
  if (TASKS_BYPASS_CACHE_WRITE.has(task)) return false;
  if (!normalized?.ok) return false;
  if (normalized.error) return false;
  if (detectAiResponseTruncation(rawText, normalized.finishReason)) return false;
  if (JSON_REQUIRED_TASKS.has(task) && (!normalized.parsedJson || normalized.rawTextOnly)) return false;
  return true;
}

function isValidCachedEntry(cached, task) {
  if (!cached || cached.ok === false || cached.error) return false;
  if (task === "anki_metadata_classification" && !cached.validated) return false;
  return true;
}

export function clearAiCoachCache(storage = window.localStorage) {
  const keys = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(`${CACHE_PREFIX}:`)) keys.push(key);
  }
  keys.forEach((key) => storage.removeItem(key));
  return keys.length;
}

export function cacheValidatedAiResponse(payload, normalized, settings = getAiSettings(), storage = window.localStorage) {
  if (!shouldWriteAiCache(payload.task, normalized, normalized.rawText, { bypassCache: false })) return false;
  if (payload.task === "anki_metadata_classification") {
    const cacheKey = getAiCacheKey(payload, settings);
    writeCachedResponse(cacheKey, { ...normalized, ok: true, validated: true, cached: false }, storage);
    return true;
  }
  return false;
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
        "Zwróć WYŁĄCZNIE poprawny JSON bez markdown i bez tekstu poza JSON.",
        "Każdy reasonPl: maksymalnie 100 znaków.",
        "Nie powtarzaj fr ani pl — id wystarczy do dopasowania.",
        "Schema:",
        "{\"items\":[{\"id\":\"\",\"type\":\"unknown|noun|verb|adjective|adverb|preposition|conjunction|expression|pronoun|numeral|determiner|interjection\",\"verbGroup\":null|\"er\"|\"irregular-or-unknown\",\"gender\":null|\"m\"|\"f\",\"plural\":null,\"lemma\":\"\",\"confidence\":0.0,\"reasonPl\":\"\"}]}",
        "Dla nieregularnych czasowników używaj verbGroup: irregular-or-unknown.",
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
  if (typeof providerPayload.content === "string") return providerPayload.content;
  return providerPayload.choices?.[0]?.message?.content?.trim() ||
    providerPayload.candidates?.[0]?.content?.parts?.map((part) => part.text).join("").trim() ||
    providerPayload.text ||
    providerPayload.response ||
    "";
}

function extractFinishReason(providerPayload) {
  if (!providerPayload || typeof providerPayload === "string") return null;
  return providerPayload.finishReason ||
    providerPayload.choices?.[0]?.finish_reason ||
    providerPayload.candidates?.[0]?.finishReason ||
    null;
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
  const json = await parseProviderResponse(response);
  return {
    content: extractRawContent(json),
    finishReason: extractFinishReason(json)
  };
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
  const json = await parseProviderResponse(response);
  return {
    content: extractRawContent(json),
    finishReason: extractFinishReason(json)
  };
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
    model: providerSettings.aiModel,
    bypassCache: Boolean(options.bypassCache)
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
  if (shouldReadAiCache(payload.task, options)) {
    const cached = readCachedResponse(cacheKey, storage);
    if (isValidCachedEntry(cached, payload.task)) {
      console.debug("[AI Coach] using cached response", { task: payload.task });
      return { ...cached, cached: true };
    }
  }

  try {
    const providerResult = await providerRequest(payload, providerSettings);
    const raw = providerResult?.content ?? "";
    const finishReason = providerResult?.finishReason ?? null;
    console.debug("[AI Coach raw response]", {
      task: payload.task,
      responseChars: raw.length,
      finishReason: finishReason || "unknown"
    });
    if (detectAiResponseTruncation(raw, finishReason)) {
      return {
        ok: false,
        task: payload.task,
        error: "ai_truncated_response",
        rawText: raw,
        parsedJson: null,
        textPl: "",
        explanation: null,
        recommendation: null,
        rawTextOnly: false,
        finishReason,
        cached: false
      };
    }
    const normalized = normalizeAiResponse(raw, payload.task);
    if (JSON_REQUIRED_TASKS.has(payload.task) && !normalized.parsedJson) {
      return {
        ok: false,
        task: payload.task,
        error: "malformed_payload",
        rawText: raw,
        parsedJson: null,
        textPl: "",
        explanation: null,
        recommendation: null,
        rawTextOnly: Boolean(raw),
        finishReason,
        cached: false
      };
    }
    const enriched = { ...normalized, finishReason, cached: false };
    console.debug("[AI Coach normalized response]", {
      task: payload.task,
      ok: enriched.ok,
      error: enriched.error || null
    });
    if (!shouldWriteAiCache(payload.task, enriched, raw, options)) {
      return enriched;
    }
    writeCachedResponse(cacheKey, enriched, storage);
    return enriched;
  } catch (error) {
    if (error?.status === 429) setAiCooldown(60000, storage);
    throw error;
  }
}

export async function testAiCoachConnection(settings = getAiSettings(), options = {}) {
  return callAiCoach({ task: "test_connection" }, settings, { ...options, bypassCache: true });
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
