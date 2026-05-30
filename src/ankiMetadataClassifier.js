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

export function buildAnkiMetadataClassificationPayload(words, options = {}) {
  const batchSize = Math.min(Math.max(options.batchSize || 20, 1), 30);
  const ambiguous = getAmbiguousAnkiWords(words).slice(0, batchSize);
  return {
    task: "anki_metadata_classification",
    items: ambiguous.map((word) => ({
      id: word.id,
      fr: word.fr,
      pl: word.pl,
      ...(word.tags?.length ? { tags: word.tags.slice(0, 8) } : {}),
      ...(word.exampleFr ? { exampleFr: word.exampleFr } : {}),
      ...(word.examplePl ? { examplePl: word.examplePl } : {})
    }))
  };
}

function clampConfidence(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.min(1, Math.max(0, number));
}

export function validateAnkiMetadataClassificationResponse(raw, expectedIds = []) {
  const parsed = raw?.parsedJson || raw;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items)) {
    return { ok: false, error: "malformed_payload", items: [] };
  }

  const allowedIds = new Set(expectedIds);
  const items = [];
  for (const entry of parsed.items) {
    if (!entry || typeof entry !== "object") return { ok: false, error: "malformed_item", items: [] };
    if (!allowedIds.has(entry.id)) continue;
    if (typeof entry.fr !== "string" || !entry.fr.trim()) return { ok: false, error: "invalid_fr", items: [] };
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
      fr: entry.fr.trim(),
      type: entry.type,
      verbGroup: entry.type === "verb" ? (entry.verbGroup || "irregular-or-unknown") : null,
      gender: entry.type === "noun" ? (entry.gender || null) : null,
      plural: entry.plural ?? null,
      adjectiveForms: entry.adjectiveForms ?? null,
      lemma: entry.lemma ?? entry.fr.trim(),
      suggestedTags: Array.isArray(entry.suggestedTags) ? entry.suggestedTags.filter((tag) => typeof tag === "string").slice(0, 8) : [],
      confidence,
      safeForSentenceGeneration: Boolean(entry.safeForSentenceGeneration),
      reasonPl: typeof entry.reasonPl === "string" ? entry.reasonPl.trim() : ""
    });
  }

  return { ok: true, error: null, items };
}

export function suggestionToPendingMetadata(suggestion, existingWord) {
  const merged = enrichAnkiWordMetadata({
    ...existingWord,
    type: suggestion.type,
    gender: suggestion.gender,
    plural: suggestion.plural,
    verbGroup: suggestion.verbGroup,
    adjectiveForms: suggestion.adjectiveForms,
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
    type: suggestion.type,
    gender: suggestion.gender,
    plural: suggestion.plural,
    verbGroup: suggestion.verbGroup,
    adjectiveForms: suggestion.adjectiveForms,
    metadataSource: "manual",
    metadataConfidence: suggestion.confidence,
    metadataEdited: true
  };
  const enriched = enrichAnkiWordMetadata(candidate);
  if (!isMetadataSufficientForSafeSentences(enriched)) {
    enriched.practiceStatus = enriched.practiceStatus === "invalid" ? "invalid" : "recognition-only";
    enriched.usableForSentences = false;
  }
  return enriched;
}

export function isSafeAiMetadataSuggestion(suggestion, existingWord) {
  const confirmed = confirmedMetadataFromSuggestion(suggestion, existingWord);
  return confirmed.practiceStatus === "sentence-ready" &&
    confirmed.usableForSentences &&
    (suggestion.confidence ?? 0) >= 0.85;
}
