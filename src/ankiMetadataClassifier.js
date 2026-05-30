import {
  cacheValidatedAiResponse,
  detectAiResponseTruncation
} from "./aiCoach.js";
import {
  enrichAnkiWordMetadata,
  getAnkiWordPracticeStatus,
  isMetadataSufficientForSafeSentences
} from "./ankiConnect.js";

export const ANKI_METADATA_TYPES = new Set([
  "unknown", "noun", "verb", "adjective", "adverb", "preposition", "conjunction", "expression",
  "pronoun", "numeral", "determiner", "interjection"
]);
export const ANKI_METADATA_TYPE_OPTIONS = [
  ["unknown", "nieznane"],
  ["noun", "rzeczownik"],
  ["verb", "czasownik"],
  ["adjective", "przymiotnik"],
  ["adverb", "przysłówek"],
  ["preposition", "przyimek"],
  ["conjunction", "spójnik"],
  ["expression", "wyrażenie"],
  ["pronoun", "zaimek"],
  ["numeral", "liczebnik"],
  ["determiner", "określnik"],
  ["interjection", "wykrzyknik"]
];
export const ANKI_METADATA_VERB_GROUPS = new Set(["er", "irregular-or-unknown"]);
export const ANKI_METADATA_GENDERS = new Set(["m", "f"]);
export const ANKI_METADATA_DEFAULT_BATCH_SIZE = 8;
export const ANKI_METADATA_MAX_BATCH_SIZE = 10;
export const ANKI_METADATA_MIN_RETRY_BATCH_SIZE = 3;

export const ANKI_RECOGNITION_ONLY_TYPES = new Set([
  "unknown", "adverb", "preposition", "conjunction", "expression",
  "pronoun", "numeral", "determiner", "interjection"
]);

const RECOGNITION_ONLY_TYPES = ANKI_RECOGNITION_ONLY_TYPES;

export const ANKI_CLASSIFIER_INFRASTRUCTURE_ERRORS = new Set([
  "ai_connection_failed",
  "ai_rate_limit",
  "ai_truncated_response",
  "ai_invalid_json",
  "missing_items_array"
]);

const TYPE_VALUES = [...ANKI_METADATA_TYPES].join("|");
const VERB_GROUP_VALUES = [...ANKI_METADATA_VERB_GROUPS].join("|");
const GENDER_VALUES = [...ANKI_METADATA_GENDERS].join("|");

function validationFailure(errorCode, details = {}) {
  return {
    ok: false,
    error: errorCode,
    items: [],
    diagnostics: {
      errorCode,
      validationIssueSummary: details.validationIssueSummary || errorCode,
      firstInvalidItemId: details.firstInvalidItemId ?? null,
      firstInvalidField: details.firstInvalidField ?? null,
      receivedValue: details.receivedValue ?? null,
      allowedValues: details.allowedValues ?? null
    },
    stats: {
      parsedItemsCount: details.parsedItemsCount ?? 0,
      acceptedCount: 0,
      rejectedCount: details.rejectedCount ?? 0,
      unknownIdCount: details.unknownIdCount ?? 0,
      duplicateIdCount: details.duplicateIdCount ?? 0
    }
  };
}

function itemRejection(id, errorCode, details = {}) {
  return {
    id: id ?? null,
    errorCode,
    firstInvalidField: details.firstInvalidField ?? null,
    receivedValue: details.receivedValue ?? null,
    validationIssueSummary: details.validationIssueSummary || errorCode,
    allowedValues: details.allowedValues ?? null
  };
}

function validationSuccess(acceptedItems, rejectedItems = [], stats = {}) {
  return {
    ok: true,
    error: null,
    items: acceptedItems,
    acceptedSuggestions: acceptedItems,
    rejectedSuggestions: rejectedItems,
    diagnostics: {
      errorCode: null,
      validationIssueSummary: null,
      firstInvalidItemId: null,
      firstInvalidField: null,
      receivedValue: null,
      allowedValues: null
    },
    stats: {
      parsedItemsCount: stats.parsedItemsCount ?? acceptedItems.length + rejectedItems.length,
      acceptedCount: acceptedItems.length,
      rejectedCount: rejectedItems.length,
      unknownIdCount: stats.unknownIdCount ?? 0,
      duplicateIdCount: stats.duplicateIdCount ?? 0
    }
  };
}

export function mapAiCoachErrorToClassifierCode(response) {
  const code = response?.error;
  if (code === "ai_truncated_response") return "ai_truncated_response";
  if (code === "ai_cooldown" || code === "rate_limit") return "ai_rate_limit";
  if (code === "malformed_payload" || code === "empty_ai_response") return "ai_invalid_json";
  if (code === "auth_error" || code === "provider_error" || code === "provider_disabled") {
    return "ai_connection_failed";
  }
  return code || null;
}

export function logAnkiClassifierBatchResult(context) {
  console.debug("[Anki AI batch result]", {
    batchIndex: context.batchIndex,
    totalBatches: context.totalBatches,
    itemCount: context.itemCount,
    aiCoachOk: context.aiCoachOk,
    parsedItemsCount: context.parsedItemsCount,
    acceptedSuggestionsCount: context.acceptedSuggestionsCount,
    rejectedSuggestionsCount: context.rejectedSuggestionsCount,
    errorCode: context.errorCode ?? null,
    validationIssueSummary: context.validationIssueSummary ?? null
  });
}

export function logAnkiClassifierValidationFailed(context) {
  console.warn("[Anki AI classifier validation failed]", {
    errorCode: context.errorCode,
    batchIndex: context.batchIndex,
    totalBatches: context.totalBatches,
    itemCount: context.itemCount,
    validationIssueSummary: context.validationIssueSummary,
    firstInvalidItemId: context.firstInvalidItemId ?? null,
    firstInvalidField: context.firstInvalidField ?? null,
    receivedValue: context.receivedValue ?? null,
    allowedValues: context.allowedValues ?? null
  });
}

export function logAnkiClassifierStopped(context) {
  console.warn("[Anki AI classifier stopped]", {
    errorCode: context.errorCode,
    completedBatches: context.completedBatches,
    totalBatches: context.totalBatches,
    collectedSuggestionsCount: context.collectedSuggestionsCount
  });
}

export function formatAnkiClassifierUserMessage(baseMessage, errorCode, showDebug = false) {
  if (!showDebug || !errorCode) return baseMessage;
  return `${baseMessage} [${errorCode}]`;
}

export function isAnkiClassifierInfrastructureError(errorCode) {
  return ANKI_CLASSIFIER_INFRASTRUCTURE_ERRORS.has(errorCode);
}

export function formatAnkiClassifierSummaryMessage(acceptedCount, rejectedCount) {
  return `Zebrano ${acceptedCount} poprawnych sugestii. Pominięto ${rejectedCount} problematycznych propozycji.`;
}

export function logAnkiClassifierItemRejected(context) {
  console.warn("[Anki AI classifier item rejected]", {
    id: context.id ?? null,
    errorCode: context.errorCode,
    firstInvalidField: context.firstInvalidField ?? null,
    receivedValue: context.receivedValue ?? null,
    validationIssueSummary: context.validationIssueSummary,
    batchIndex: context.batchIndex ?? null
  });
}

export function getAmbiguousAnkiWords(words = []) {
  return words.filter((word) => {
    const status = getAnkiWordPracticeStatus(word);
    if (status.practiceStatus === "invalid") return false;
    if (status.practiceStatus === "needs-review") return true;
    if (word.type === "unknown") return true;
    if (word.type === "noun" && !word.gender) return true;
    if (word.type === "verb" && !word.verbGroup) return true;
    return false;
  });
}

export function splitAnkiMetadataBatches(words, batchSize = ANKI_METADATA_DEFAULT_BATCH_SIZE) {
  const ambiguous = getAmbiguousAnkiWords(words);
  const size = Math.min(Math.max(batchSize, 1), ANKI_METADATA_MAX_BATCH_SIZE);
  const batches = [];
  for (let index = 0; index < ambiguous.length; index += size) {
    batches.push(ambiguous.slice(index, index + size));
  }
  return batches;
}

export function buildAnkiMetadataClassificationPayload(batchWords, options = {}) {
  const words = Array.isArray(batchWords) ? batchWords : [];
  return {
    task: "anki_metadata_classification",
    items: words.map((word) => ({
      id: word.id,
      fr: word.fr,
      pl: word.pl,
      ...(word.tags?.length ? { tags: word.tags.slice(0, 4) } : {})
    }))
  };
}

function clampConfidence(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.min(1, Math.max(0, number));
}

function trimReasonPl(value) {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length > 100 ? `${text.slice(0, 97)}…` : text;
}

function wordsByIdMap(words = []) {
  return new Map(words.map((word) => [word.id, word]));
}

export function validateAnkiMetadataClassificationResponse(raw, expectedIds = [], wordsById = new Map()) {
  const parsed = raw?.parsedJson ?? (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null);
  if (!parsed || typeof parsed !== "object") {
    return validationFailure("ai_invalid_json", {
      validationIssueSummary: "Brak poprawnego obiektu JSON w odpowiedzi AI",
      firstInvalidField: "parsedJson",
      receivedValue: raw?.parsedJson == null ? "null" : typeof raw?.parsedJson
    });
  }
  if (!Array.isArray(parsed.items)) {
    return validationFailure("missing_items_array", {
      validationIssueSummary: "Odpowiedź AI nie zawiera tablicy items",
      firstInvalidField: "items",
      receivedValue: parsed.items == null ? "null" : typeof parsed.items
    });
  }

  const parsedItemsCount = parsed.items.length;
  const allowedIds = new Set(expectedIds);
  const seenIds = new Set();
  const acceptedItems = [];
  const rejectedSuggestions = [];
  let unknownIdCount = 0;
  let duplicateIdCount = 0;

  for (const entry of parsed.items) {
    if (!entry || typeof entry !== "object") {
      rejectedSuggestions.push(itemRejection(null, "malformed_item", {
        firstInvalidField: "items[]",
        receivedValue: typeof entry,
        validationIssueSummary: "Element items nie jest obiektem"
      }));
      continue;
    }
    if (!entry.id) {
      rejectedSuggestions.push(itemRejection(null, "missing_required_field", {
        firstInvalidField: "id",
        receivedValue: entry.id,
        validationIssueSummary: "Brak wymaganego pola id"
      }));
      continue;
    }
    if (!allowedIds.has(entry.id)) {
      unknownIdCount += 1;
      rejectedSuggestions.push(itemRejection(entry.id, "unknown_word_id", {
        firstInvalidField: "id",
        receivedValue: entry.id,
        validationIssueSummary: "Id spoza bieżącej paczki"
      }));
      continue;
    }
    if (seenIds.has(entry.id)) {
      duplicateIdCount += 1;
      rejectedSuggestions.push(itemRejection(entry.id, "duplicate_word_id", {
        firstInvalidField: "id",
        receivedValue: entry.id,
        validationIssueSummary: "Zduplikowane id w odpowiedzi AI"
      }));
      continue;
    }
    seenIds.add(entry.id);
    const localWord = wordsById.get(entry.id);
    if (!localWord) {
      unknownIdCount += 1;
      rejectedSuggestions.push(itemRejection(entry.id, "unknown_word_id", {
        firstInvalidField: "id",
        receivedValue: entry.id,
        validationIssueSummary: "Brak lokalnego słówka dla id"
      }));
      continue;
    }
    if (entry.type == null || entry.type === "") {
      rejectedSuggestions.push(itemRejection(entry.id, "missing_required_field", {
        firstInvalidField: "type",
        receivedValue: entry.type,
        validationIssueSummary: "Brak wymaganego pola type"
      }));
      continue;
    }
    if (!ANKI_METADATA_TYPES.has(entry.type)) {
      rejectedSuggestions.push(itemRejection(entry.id, "unsupported_type", {
        firstInvalidField: "type",
        receivedValue: entry.type,
        allowedValues: TYPE_VALUES,
        validationIssueSummary: `Nieobsługiwany type: ${entry.type}`
      }));
      continue;
    }
    if (entry.verbGroup != null && !ANKI_METADATA_VERB_GROUPS.has(entry.verbGroup)) {
      rejectedSuggestions.push(itemRejection(entry.id, "unsupported_verb_group", {
        firstInvalidField: "verbGroup",
        receivedValue: entry.verbGroup,
        allowedValues: VERB_GROUP_VALUES,
        validationIssueSummary: `Nieobsługiwany verbGroup: ${entry.verbGroup}`
      }));
      continue;
    }
    if (entry.gender != null && !ANKI_METADATA_GENDERS.has(entry.gender)) {
      rejectedSuggestions.push(itemRejection(entry.id, "unsupported_gender", {
        firstInvalidField: "gender",
        receivedValue: entry.gender,
        allowedValues: GENDER_VALUES,
        validationIssueSummary: `Nieobsługiwany gender: ${entry.gender}`
      }));
      continue;
    }
    const confidence = entry.confidence == null ? null : clampConfidence(entry.confidence);
    if (entry.confidence != null && confidence == null) {
      rejectedSuggestions.push(itemRejection(entry.id, "invalid_confidence", {
        firstInvalidField: "confidence",
        receivedValue: entry.confidence,
        allowedValues: "0–1",
        validationIssueSummary: "Pole confidence ma nieprawidłową wartość"
      }));
      continue;
    }
    acceptedItems.push({
      id: entry.id,
      fr: localWord.fr,
      pl: localWord.pl,
      type: entry.type,
      verbGroup: entry.type === "verb" ? (entry.verbGroup || "irregular-or-unknown") : null,
      gender: entry.type === "noun" ? (entry.gender || null) : null,
      plural: entry.plural ?? null,
      lemma: entry.lemma ?? localWord.fr,
      confidence,
      reasonPl: trimReasonPl(entry.reasonPl)
    });
  }

  return validationSuccess(acceptedItems, rejectedSuggestions, {
    parsedItemsCount,
    unknownIdCount,
    duplicateIdCount
  });
}

export function suggestionToPendingMetadata(suggestion, existingWord) {
  const merged = enrichAnkiWordMetadata({
    ...existingWord,
    fr: existingWord.fr,
    pl: existingWord.pl,
    type: suggestion.type,
    gender: suggestion.gender,
    plural: suggestion.plural,
    verbGroup: suggestion.verbGroup,
    metadataSource: "ai",
    metadataConfidence: suggestion.confidence,
    metadataEdited: false
  });
  return {
    ...merged,
    aiSuggestion: suggestion,
    practiceStatus: "needs-review",
    usableForSentences: false
  };
}

export function confirmedMetadataFromSuggestion(suggestion, existingWord) {
  const candidate = {
    ...existingWord,
    fr: existingWord.fr,
    pl: existingWord.pl,
    type: suggestion.type,
    gender: suggestion.gender,
    plural: suggestion.plural,
    verbGroup: suggestion.verbGroup,
    metadataSource: "manual",
    metadataConfidence: suggestion.confidence,
    metadataEdited: true
  };
  const enriched = enrichAnkiWordMetadata(candidate);
  if (RECOGNITION_ONLY_TYPES.has(suggestion.type) || !isMetadataSufficientForSafeSentences(enriched)) {
    enriched.practiceStatus = enriched.practiceStatus === "invalid" ? "invalid" : "recognition-only";
    enriched.usableForSentences = false;
  }
  return enriched;
}

export function isSafeAiMetadataSuggestion(suggestion, existingWord) {
  if (RECOGNITION_ONLY_TYPES.has(suggestion.type)) return false;
  if (suggestion.type === "verb" && suggestion.verbGroup !== "er") return false;
  const confirmed = confirmedMetadataFromSuggestion(suggestion, existingWord);
  return confirmed.practiceStatus === "sentence-ready" &&
    confirmed.usableForSentences &&
    (suggestion.confidence ?? 0) >= 0.85;
}

function emitBatchDiagnostics(batchContext, response, validated, batchFailureCode = null) {
  const parsedItemsCount = Array.isArray(response?.parsedJson?.items)
    ? response.parsedJson.items.length
    : validated?.stats?.parsedItemsCount || 0;
  const acceptedSuggestionsCount = validated?.acceptedSuggestions?.length ?? validated?.items?.length ?? 0;
  const rejectedSuggestionsCount = validated?.rejectedSuggestions?.length ??
    validated?.stats?.rejectedCount ?? 0;
  const errorCode = batchFailureCode ||
    (validated.ok ? null : validated.diagnostics?.errorCode || validated.error) ||
    mapAiCoachErrorToClassifierCode(response);
  const validationIssueSummary = validated?.diagnostics?.validationIssueSummary || errorCode;

  logAnkiClassifierBatchResult({
    batchIndex: batchContext.batchIndex,
    totalBatches: batchContext.totalBatches,
    itemCount: batchContext.itemCount,
    aiCoachOk: response?.ok !== false && !response?.error,
    parsedItemsCount,
    acceptedSuggestionsCount,
    rejectedSuggestionsCount,
    errorCode,
    validationIssueSummary
  });

  if (!validated.ok && validated.diagnostics) {
    logAnkiClassifierValidationFailed({
      errorCode: validated.diagnostics.errorCode || validated.error,
      batchIndex: batchContext.batchIndex,
      totalBatches: batchContext.totalBatches,
      itemCount: batchContext.itemCount,
      validationIssueSummary: validated.diagnostics.validationIssueSummary,
      firstInvalidItemId: validated.diagnostics.firstInvalidItemId,
      firstInvalidField: validated.diagnostics.firstInvalidField,
      receivedValue: validated.diagnostics.receivedValue,
      allowedValues: validated.diagnostics.allowedValues
    });
  } else if (batchFailureCode) {
    logAnkiClassifierValidationFailed({
      errorCode: batchFailureCode,
      batchIndex: batchContext.batchIndex,
      totalBatches: batchContext.totalBatches,
      itemCount: batchContext.itemCount,
      validationIssueSummary: batchFailureCode,
      firstInvalidItemId: null,
      firstInvalidField: null,
      receivedValue: null,
      allowedValues: null
    });
  } else {
    for (const rejection of validated.rejectedSuggestions || []) {
      logAnkiClassifierItemRejected({
        ...rejection,
        batchIndex: batchContext.batchIndex
      });
    }
  }

  return { errorCode, validationIssueSummary };
}

async function runClassificationBatch(batchWords, callAiCoachFn, settings, options = {}) {
  const batchContext = {
    batchIndex: options.batchIndex ?? null,
    totalBatches: options.totalBatches ?? null,
    itemCount: batchWords.length
  };
  const payload = buildAnkiMetadataClassificationPayload(batchWords);
  const wordsById = wordsByIdMap(options.allWords || batchWords);
  let response;
  try {
    response = await callAiCoachFn(payload, settings, {
      storage: options.storage,
      bypassCache: Boolean(options.bypassCache)
    });
  } catch (error) {
    const errorCode = error?.status === 429 ? "ai_rate_limit" : "ai_connection_failed";
    const failedValidated = validationFailure(errorCode, {
      validationIssueSummary: errorCode
    });
    emitBatchDiagnostics(batchContext, { ok: false, error: errorCode }, failedValidated, errorCode);
    return { ok: false, error: errorCode, items: [], response: null, payload, diagnostics: failedValidated.diagnostics };
  }

  if (response?.error === "ai_truncated_response" || detectAiResponseTruncation(response?.rawText, response?.finishReason)) {
    const errorCode = "ai_truncated_response";
    const failedValidated = validationFailure(errorCode, { validationIssueSummary: errorCode });
    emitBatchDiagnostics(batchContext, response, failedValidated, errorCode);
    return { ok: false, error: errorCode, items: [], response, payload, diagnostics: failedValidated.diagnostics };
  }

  const validated = validateAnkiMetadataClassificationResponse(
    response,
    batchWords.map((word) => word.id),
    wordsById
  );
  const batchFailureCode = !validated.ok
    ? (mapAiCoachErrorToClassifierCode(response) || validated.error || "ai_invalid_json")
    : null;
  emitBatchDiagnostics(batchContext, response, validated, batchFailureCode);

  if (!validated.ok) {
    const errorCode = batchFailureCode || validated.error || "ai_invalid_json";
    return {
      ok: false,
      error: errorCode,
      items: [],
      rejectedSuggestions: [],
      response,
      payload,
      diagnostics: validated.diagnostics
    };
  }
  if (!options.bypassCache) {
    cacheValidatedAiResponse(payload, { ...response, parsedJson: response.parsedJson, ok: true }, settings, options.storage);
  }
  return {
    ok: true,
    error: null,
    items: validated.items,
    rejectedSuggestions: validated.rejectedSuggestions || [],
    response,
    payload,
    diagnostics: validated.diagnostics
  };
}

async function runBatchWithTruncationRetry(batchWords, callAiCoachFn, settings, options = {}) {
  let result = await runClassificationBatch(batchWords, callAiCoachFn, settings, options);
  if (result.error !== "ai_truncated_response" || batchWords.length <= ANKI_METADATA_MIN_RETRY_BATCH_SIZE) {
    return result;
  }
  const halfSize = Math.max(ANKI_METADATA_MIN_RETRY_BATCH_SIZE, Math.floor(batchWords.length / 2));
  if (halfSize >= batchWords.length) return result;

  const mergedItems = [];
  const mergedRejected = [];
  for (let index = 0; index < batchWords.length; index += halfSize) {
    const chunk = batchWords.slice(index, index + halfSize);
    const chunkResult = await runClassificationBatch(chunk, callAiCoachFn, settings, {
      ...options,
      bypassCache: true
    });
    if (!chunkResult.ok) {
      return {
        ...chunkResult,
        items: mergedItems,
        rejectedSuggestions: [...mergedRejected, ...(chunkResult.rejectedSuggestions || [])]
      };
    }
    mergedItems.push(...chunkResult.items);
    mergedRejected.push(...(chunkResult.rejectedSuggestions || []));
  }
  return { ok: true, error: null, items: mergedItems, rejectedSuggestions: mergedRejected };
}

export async function classifyAnkiMetadataSequential(words, callAiCoachFn, settings, options = {}) {
  const batchSize = Math.min(
    Math.max(options.batchSize || ANKI_METADATA_DEFAULT_BATCH_SIZE, 1),
    ANKI_METADATA_MAX_BATCH_SIZE
  );
  const batches = splitAnkiMetadataBatches(words, batchSize);
  const wordsById = wordsByIdMap(words);
  const collected = [];
  const rejectedSuggestions = [];
  const onProgress = options.onProgress || (() => {});

  for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
    onProgress({
      batchIndex: batchIndex + 1,
      totalBatches: batches.length,
      itemCount: batches[batchIndex].length
    });
    const result = await runBatchWithTruncationRetry(batches[batchIndex], callAiCoachFn, settings, {
      ...options,
      allWords: words,
      bypassCache: Boolean(options.bypassCache),
      batchIndex: batchIndex + 1,
      totalBatches: batches.length
    });
    if (!result.ok) {
      const errorCode = result.error || result.diagnostics?.errorCode || "ai_invalid_json";
      logAnkiClassifierStopped({
        errorCode,
        completedBatches: batchIndex,
        totalBatches: batches.length,
        collectedSuggestionsCount: collected.length
      });
      return {
        ok: false,
        error: errorCode,
        items: collected,
        rejectedSuggestions,
        stoppedAtBatch: batchIndex + 1,
        totalBatches: batches.length,
        diagnostics: result.diagnostics
      };
    }
    rejectedSuggestions.push(...(result.rejectedSuggestions || []));
    collected.push(...result.items.map((item) => ({
      suggestion: item,
      word: wordsById.get(item.id)
    })).filter((entry) => entry.word));
  }

  return {
    ok: true,
    error: null,
    items: collected,
    rejectedSuggestions,
    acceptedCount: collected.length,
    rejectedCount: rejectedSuggestions.length,
    totalBatches: batches.length
  };
}
