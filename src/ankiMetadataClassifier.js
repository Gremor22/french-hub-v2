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
  "unknown", "noun", "verb", "adjective", "adverb", "preposition", "conjunction", "expression"
]);
export const ANKI_METADATA_VERB_GROUPS = new Set(["er", "irregular-or-unknown"]);
export const ANKI_METADATA_GENDERS = new Set(["m", "f"]);
export const ANKI_METADATA_DEFAULT_BATCH_SIZE = 8;
export const ANKI_METADATA_MAX_BATCH_SIZE = 10;
export const ANKI_METADATA_MIN_RETRY_BATCH_SIZE = 3;

const RECOGNITION_ONLY_TYPES = new Set([
  "unknown", "adverb", "preposition", "conjunction", "expression"
]);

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
  const parsed = raw?.parsedJson || raw;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
    return { ok: false, error: "malformed_payload", items: [] };
  }

  const allowedIds = new Set(expectedIds);
  const items = [];
  for (const entry of parsed.items) {
    if (!entry || typeof entry !== "object") return { ok: false, error: "malformed_item", items: [] };
    if (!allowedIds.has(entry.id)) continue;
    const localWord = wordsById.get(entry.id);
    if (!localWord) continue;
    if (!ANKI_METADATA_TYPES.has(entry.type)) return { ok: false, error: "invalid_type", items: [] };
    if (entry.verbGroup != null && !ANKI_METADATA_VERB_GROUPS.has(entry.verbGroup)) {
      return { ok: false, error: "invalid_verb_group", items: [] };
    }
    if (entry.gender != null && !ANKI_METADATA_GENDERS.has(entry.gender)) {
      return { ok: false, error: "invalid_gender", items: [] };
    }
    const confidence = entry.confidence == null ? null : clampConfidence(entry.confidence);
    if (entry.confidence != null && confidence == null) {
      return { ok: false, error: "invalid_confidence", items: [] };
    }
    items.push({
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

  return { ok: true, error: null, items };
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

async function runClassificationBatch(batchWords, callAiCoachFn, settings, options = {}) {
  const payload = buildAnkiMetadataClassificationPayload(batchWords);
  const wordsById = wordsByIdMap(options.allWords || batchWords);
  const response = await callAiCoachFn(payload, settings, {
    storage: options.storage,
    bypassCache: Boolean(options.bypassCache)
  });
  if (response?.error === "ai_truncated_response" || detectAiResponseTruncation(response?.rawText, response?.finishReason)) {
    return { ok: false, error: "ai_truncated_response", items: [], response, payload };
  }
  const validated = validateAnkiMetadataClassificationResponse(
    response,
    batchWords.map((word) => word.id),
    wordsById
  );
  if (!validated.ok || !validated.items.length) {
    return { ok: false, error: validated.error || "malformed_payload", items: [], response, payload };
  }
  if (!options.bypassCache) {
    cacheValidatedAiResponse(payload, { ...response, parsedJson: response.parsedJson, ok: true }, settings, options.storage);
  }
  return { ok: true, error: null, items: validated.items, response, payload };
}

async function runBatchWithTruncationRetry(batchWords, callAiCoachFn, settings, options = {}) {
  let result = await runClassificationBatch(batchWords, callAiCoachFn, settings, options);
  if (result.error !== "ai_truncated_response" || batchWords.length <= ANKI_METADATA_MIN_RETRY_BATCH_SIZE) {
    return result;
  }
  const halfSize = Math.max(ANKI_METADATA_MIN_RETRY_BATCH_SIZE, Math.floor(batchWords.length / 2));
  if (halfSize >= batchWords.length) return result;

  const mergedItems = [];
  for (let index = 0; index < batchWords.length; index += halfSize) {
    const chunk = batchWords.slice(index, index + halfSize);
    const chunkResult = await runClassificationBatch(chunk, callAiCoachFn, settings, {
      ...options,
      bypassCache: true
    });
    if (!chunkResult.ok) return { ...chunkResult, items: mergedItems };
    mergedItems.push(...chunkResult.items);
  }
  return { ok: true, error: null, items: mergedItems };
}

export async function classifyAnkiMetadataSequential(words, callAiCoachFn, settings, options = {}) {
  const batchSize = Math.min(
    Math.max(options.batchSize || ANKI_METADATA_DEFAULT_BATCH_SIZE, 1),
    ANKI_METADATA_MAX_BATCH_SIZE
  );
  const batches = splitAnkiMetadataBatches(words, batchSize);
  const wordsById = wordsByIdMap(words);
  const collected = [];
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
      bypassCache: Boolean(options.bypassCache)
    });
    if (!result.ok) {
      return {
        ok: false,
        error: result.error,
        items: collected,
        stoppedAtBatch: batchIndex + 1,
        totalBatches: batches.length
      };
    }
    collected.push(...result.items.map((item) => ({
      suggestion: item,
      word: wordsById.get(item.id)
    })).filter((entry) => entry.word));
  }

  return {
    ok: true,
    error: null,
    items: collected,
    totalBatches: batches.length
  };
}
