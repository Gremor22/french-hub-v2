import { normalizeAnswer, stripAccents } from "./utils.js";

export function normalizeGrammarSource(rawSource, sourceId = "francais_interactif") {
  return (rawSource?.grammar_points || []).map((point, index) => ({
    id: point.id || `${sourceId}-${index + 1}`,
    sourceId,
    chapter: point.chapter || point.chapter_number || null,
    chapterTitle: point.chapterTitle || point.chapter_title || "",
    topic: point.topic || point.title || "",
    category: point.category || "",
    difficulty: point.difficulty || point.level || "",
    forms: point.forms || [],
    rules: point.rules || point.rule ? point.rules || [point.rule] : [],
    examples: point.examples || [],
    notes: point.notes || point.notesPl || ""
  }));
}

export function getLexiconEntry(lexicon, lexiconId) {
  return (lexicon || []).find((entry) => entry.id === lexiconId) || null;
}

export function getLexicalPolishLabel(lexicon, lexicalItem) {
  const entry = getLexiconEntry(lexicon, lexicalItem?.lexiconId);
  return entry?.pl?.join("/") || lexicalItem?.plText || lexicalItem?.lexiconId || "";
}

export function normalizeLexicalText(value) {
  return stripAccents(normalizeAnswer(value));
}

function normalizeGlossKey(value) {
  return normalizeLexicalText(value).replace(/\s+/g, " ");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function visibleExerciseText(exercise) {
  return [
    exercise.promptPl,
    exercise.prompt,
    exercise.visibleSentence,
    exercise.sentence,
    exercise.question
  ].filter(Boolean).join(" ");
}

function visiblePolishProductionText(exercise) {
  const text = [
    exercise.promptPl,
    exercise.prompt,
    exercise.question
  ].filter(Boolean).join(" ");
  const colonIndex = text.indexOf(":");
  return colonIndex >= 0 ? text.slice(colonIndex + 1) : text;
}

function answerExclusionSet(exercise) {
  return new Set([
    exercise.expectedAnswer,
    exercise.targetAnswer,
    exercise.correctAnswer,
    exercise.answer,
    ...(exercise.acceptedAnswers || []),
    ...(exercise.grammarTargets || [])
  ].filter(Boolean).flatMap((value) => {
    const normalized = normalizeAnswer(value);
    const stripped = stripAccents(normalized);
    return [normalized, stripped, ...normalized.split(" ").filter(Boolean), ...stripped.split(" ").filter(Boolean)];
  }));
}

function lexiconFrenchForms(entry) {
  return [
    entry.fr,
    entry.frFeminine,
    entry.frPlural,
    ...(entry.frForms || []),
    ...(entry.aliasesFr || []),
    ...(entry.expressionForms || [])
  ].filter(Boolean);
}

function lexiconPolishForms(entry) {
  return [
    ...(entry.pl || []),
    ...(entry.plForms || []),
    ...(entry.aliasesPl || []),
    ...(entry.expressionFormsPl || [])
  ].filter(Boolean);
}

function frenchFormForPolishMatch(entry, matchedPolishForm) {
  const polishForms = lexiconPolishForms(entry).map((form) => normalizeGlossKey(form));
  const index = polishForms.indexOf(normalizeGlossKey(matchedPolishForm));
  const frenchForms = [
    entry.fr,
    entry.frFeminine,
    entry.frPlural,
    entry.frFemininePlural,
    ...(entry.frForms || []),
    ...(entry.expressionForms || []),
    ...(entry.aliasesFr || [])
  ].filter(Boolean);
  if ((entry.plForms || []).length && (entry.frForms || []).length === (entry.plForms || []).length) {
    const plIndex = (entry.plForms || []).map((form) => normalizeGlossKey(form)).indexOf(normalizeGlossKey(matchedPolishForm));
    if (plIndex >= 0 && entry.frForms[plIndex]) return entry.frForms[plIndex];
  }
  if (polishForms.length === frenchForms.length && index >= 0 && frenchForms[index]) return frenchForms[index];
  return entry.requiredForm || entry.fr || frenchForms[0] || "";
}

function translationForEntry(entry, matchedSurface) {
  if (!entry?.pl?.length) return "";
  const forms = (entry.frForms || []).map((form) => normalizeGlossKey(form));
  const index = forms.indexOf(normalizeGlossKey(matchedSurface));
  if (forms.length > 1 && forms.length === entry.pl.length && index >= 0 && entry.pl[index]) return entry.pl[index];
  return entry.pl.join(" / ");
}

function findVisibleSurface(text, form) {
  const escaped = escapeRegExp(form).replace(/['’]/g, "['’]");
  const startsWithWord = /^[\p{L}\p{N}]/u.test(form);
  const endsWithWord = /[\p{L}\p{N}]$/u.test(form);
  const pattern = `${startsWithWord ? "(?<![\\p{L}\\p{N}])" : ""}${escaped}${endsWithWord ? "(?![\\p{L}\\p{N}])" : ""}`;
  const match = text.match(new RegExp(pattern, "iu"));
  return match ? match[0] : null;
}

const INSTRUCTION_STOPWORDS = new Set([
  "do", "forma", "formę", "pasuje", "wybierz", "wpisz", "uzupełnij", "napisz", "po", "francusku", "zdanie", "przetłumacz", "która", "poprawną", "poprawna", "brakującą", "brakujaca", "słowo", "slowo"
].map(normalizeGlossKey));

export function extractFrenchSegments(text) {
  if (!text) return [];
  const segments = [];
  
  // 1. If there are quotes, extract text inside the quotes.
  const quoteRegex = /[„«“"']([^„”«»“”"'\n]+)[”»“"']/g;
  let match;
  quoteRegex.lastIndex = 0;
  while ((match = quoteRegex.exec(text)) !== null) {
    const matchedText = match[1];
    const index = text.indexOf(matchedText, match.index);
    segments.push({ text: matchedText.trim(), index });
  }
  if (segments.length > 0) {
    return segments;
  }

  // 2. If there is a slash, take the part before the slash.
  if (text.includes("/")) {
    const partBefore = text.split("/")[0];
    let index = 0;
    let segmentText = partBefore;
    if (partBefore.includes(":")) {
      const colonIdx = partBefore.indexOf(":");
      index = colonIdx + 1;
      segmentText = partBefore.slice(index);
    }
    segments.push({ text: segmentText.trim(), index: index + (partBefore.length - partBefore.trimStart().length) });
    return segments;
  }

  // 3. If there is a colon, take the part after the colon.
  if (text.includes(":")) {
    const colonIdx = text.indexOf(":");
    const partAfter = text.slice(colonIdx + 1);
    segments.push({ text: partAfter.trim(), index: colonIdx + 1 + (partAfter.length - partAfter.trimStart().length) });
    return segments;
  }

  // 4. Otherwise, the whole text
  segments.push({ text: text.trim(), index: text.length - text.trimStart().length });
  return segments;
}

export function resolveGlossItemsForExercise(exercise, lexicon = []) {
  if (isProductionLikeExercise(exercise)) return [];
  const text = visibleExerciseText(exercise);
  if (!text) return [];
  const segments = extractFrenchSegments(text);
  const excludedAnswers = answerExclusionSet(exercise);
  
  const manual = (exercise.glossItems || []).map((item) => ({
    surface: item.surface,
    lexiconId: item.lexiconId || item.surface,
    translationPl: item.translationPl || getLexiconEntry(lexicon, item.lexiconId)?.pl?.join(" / ") || "",
    notePl: item.notePl || getLexiconEntry(lexicon, item.lexiconId)?.notesPl || "",
    source: "manual"
  })).filter((item) => {
    if (!item.surface) return false;
    if (INSTRUCTION_STOPWORDS.has(normalizeGlossKey(item.surface))) return false;
    return text.includes(item.surface);
  });

  const seen = new Set(manual.map((item) => `${normalizeGlossKey(item.surface)}:${item.lexiconId}`));
  const seenSurfaces = new Set(manual.map((item) => normalizeGlossKey(item.surface)));
  const autoCandidates = [];
  
  for (const entry of lexicon || []) {
    for (const form of lexiconFrenchForms(entry)) {
      const normalizedForm = normalizeAnswer(form);
      if (!normalizedForm || excludedAnswers.has(normalizedForm)) continue;
      
      let foundSurface = null;
      let foundIndex = -1;
      for (const seg of segments) {
        const surface = findVisibleSurface(seg.text, form);
        if (surface) {
          foundSurface = surface;
          foundIndex = seg.index + seg.text.indexOf(surface);
          break;
        }
      }
      if (!foundSurface) continue;
      if (INSTRUCTION_STOPWORDS.has(normalizeGlossKey(foundSurface))) continue;
      
      const key = `${normalizeGlossKey(foundSurface)}:${entry.id}`;
      if (seen.has(key) || seenSurfaces.has(normalizeGlossKey(foundSurface))) continue;
      
      autoCandidates.push({
        surface: foundSurface,
        startIndex: foundIndex,
        lexiconId: entry.id,
        translationPl: translationForEntry(entry, foundSurface),
        notePl: entry.notesPl || "",
        source: "auto"
      });
      seen.add(key);
      seenSurfaces.add(normalizeGlossKey(foundSurface));
    }
  }

  const occupied = [];
  const resolvedAuto = autoCandidates
    .sort((a, b) => b.surface.length - a.surface.length)
    .filter((item) => {
      const start = item.startIndex;
      const end = start + item.surface.length;
      const overlaps = occupied.some(([usedStart, usedEnd]) => start < usedEnd && end > usedStart);
      if (overlaps) return false;
      occupied.push([start, end]);
      return true;
    });

  return [...manual, ...resolvedAuto];
}

function isProductionLikeExercise(exercise) {
  const prompt = `${exercise.promptPl || ""} ${exercise.prompt || ""} ${exercise.question || ""}`.toLowerCase();
  return exercise.phase === "production" ||
    exercise.type === "sentence_building" ||
    exercise.type === "translation_to_french" ||
    prompt.includes("napisz po francusku");
}

export function wouldRevealTargetGrammar(item, exercise) {
  const targetGrammar = Array.isArray(exercise.targetGrammar)
    ? exercise.targetGrammar.join(" ")
    : String(exercise.targetGrammar || "");
  const isEtre = /(?:^|\s|,)être(?:\s|,|$)|(?:^|\s|,)etre(?:\s|,|$)/i.test(targetGrammar);
  const isErPresent = /(?:^|\s|,)er-verbs-present(?:\s|,|$)/i.test(targetGrammar);
  const isNegation = /(?:^|\s|,)negation-ne-pas(?:\s|,|$)/i.test(targetGrammar);
  const isIndefiniteArticle = /(?:^|\s|,)indefinite-articles(?:\s|,|$)/i.test(targetGrammar);
  const isDefiniteArticle = /(?:^|\s|,)definite-articles(?:\s|,|$)/i.test(targetGrammar);
  const isPartitiveArticle = /(?:^|\s|,)partitive-articles(?:\s|,|$)/i.test(targetGrammar);
  const isContractedForm = /(?:^|\s|,)contracted-forms(?:\s|,|$)/i.test(targetGrammar);
  if (isErPresent && item.pos === "verb") return true;
  if (isNegation && (item.pos === "verb" || item.pos === "particle")) return true;
  if (isNegation && /(?:^|\s)(?:ne|n'|n’|pas)(?:\s|$)/i.test(`${item.translationFr || ""} ${item.requiredForm || ""}`)) return true;
  if (isIndefiniteArticle && (item.pos === "article" || /^(?:un|une|des)(?:\s|$)/i.test(normalizeAnswer(item.translationFr || item.requiredForm || "")))) return true;
  if (isDefiniteArticle && (item.pos === "article" || /^(?:le|la|l'|les)(?:\s|$)/i.test(normalizeAnswer(item.translationFr || item.requiredForm || "")))) return true;
  if (isPartitiveArticle && (item.pos === "article" || /^(?:du|de la|de l'|des)(?:\s|$)/i.test(normalizeAnswer(item.translationFr || item.requiredForm || "")))) return true;
  if (isContractedForm && /^(?:au|aux|du|des|à la|à l'|de la|de l')(?:\s|$)/i.test(normalizeAnswer(item.translationFr || item.requiredForm || ""))) return true;
  const isSimpleQuestions = /(?:^|\s|,)simple-questions(?:\s|,|$)/i.test(targetGrammar);
  if (isSimpleQuestions) {
    const val = `${item.translationFr || ""} ${item.requiredForm || ""}`.toLowerCase();
    if (val.includes("est-ce") || val.includes("est-ce que") || val.includes("est-ce qu'") || val.includes("est-ce qu’") || val.includes("n'est-ce pas") || val.includes("-") || item.pos === "question_marker") {
      return true;
    }
  }
  if (!isEtre) return false;

  const value = normalizeGlossKey(`${item.translationFr || ""} ${item.requiredForm || ""}`);
  const etreForms = [
    "suis", "es", "est", "sommes", "etes", "êtes", "sont",
    "je suis", "tu es", "il est", "elle est", "on est",
    "nous sommes", "vous etes", "vous êtes", "ils sont", "elles sont"
  ].map(normalizeGlossKey);

  if (item.pos === "verb_phrase" || String(item.lexiconId || "").startsWith("etre-")) {
    return etreForms.some((form) => value.includes(form));
  }
  return false;
}

export function resolveLexicalItemsForExercise(exercise, lexicon = []) {
  const text = visiblePolishProductionText(exercise);
  if (!text || !isProductionLikeExercise(exercise)) return [];

  const manual = (exercise.lexicalItems || []).map((item) => {
    const entry = getLexiconEntry(lexicon, item.lexiconId);
    return {
      plText: item.plText,
      lexiconId: item.lexiconId || item.plText,
      requiredForm: item.requiredForm || entry?.fr || "",
      translationFr: item.translationFr || item.requiredForm || entry?.fr || "",
      notePl: item.notePl || entry?.notesPl || "",
      role: item.role || "support_vocab",
      source: "manual",
      pos: entry?.pos || item.pos || ""
    };
  }).filter((item) => {
    if (!item.plText) return false;
    if (INSTRUCTION_STOPWORDS.has(normalizeGlossKey(item.plText))) return false;
    return text.includes(item.plText);
  });

  const seenSurfaces = new Set(manual.map((item) => normalizeGlossKey(item.plText)));
  const autoCandidates = [];
  for (const entry of lexicon || []) {
    for (const form of lexiconPolishForms(entry)) {
      const surface = findVisibleSurface(text, form);
      if (!surface) continue;
      if (INSTRUCTION_STOPWORDS.has(normalizeGlossKey(surface))) continue;
      const normalizedSurface = normalizeGlossKey(surface);
      if (seenSurfaces.has(normalizedSurface)) continue;
      const requiredForm = frenchFormForPolishMatch(entry, form);
      const item = {
        plText: surface,
        lexiconId: entry.id,
        requiredForm,
        translationFr: requiredForm,
        notePl: entry.notesPl || "",
        role: "support_vocab",
        source: "auto",
        pos: entry.pos || ""
      };
      if (wouldRevealTargetGrammar(item, exercise)) continue;
      autoCandidates.push(item);
      seenSurfaces.add(normalizedSurface);
    }
  }

  const occupied = [];
  const resolvedAuto = autoCandidates
    .sort((a, b) => b.plText.length - a.plText.length)
    .filter((item) => {
      const start = text.indexOf(item.plText);
      if (start < 0) return false;
      const end = start + item.plText.length;
      const overlaps = occupied.some(([usedStart, usedEnd]) => start < usedEnd && end > usedStart);
      if (overlaps) return false;
      occupied.push([start, end]);
      return true;
    });

  return [...manual, ...resolvedAuto];
}

const COVERAGE_STOPWORDS = new Set([
  "uzupełnij", "napisz", "po", "francusku", "co", "znaczy", "wybierz", "poprawną", "poprawna",
  "forma", "pasuje", "do", "które", "która", "zdanie", "przetłumacz", "wpisz", "brakującą",
  "brakujaca", "ja", "ty", "on", "ona", "my", "wy", "oni", "one", "jestem", "jesteś",
  "jesteście", "jesteśmy", "jest", "są", "mówię", "mówisz", "mówi", "lubie", "lubię",
  "mam", "masz", "ma", "mamy", "macie", "mają", "lekcja", "checkpoint", "może", "znaczyć",
  "pokazuje", "elizję", "zdaniu", "formę", "poprawne", "poprawny", "brakujące",
  "avoir", "être", "etre", "szyk", "dla", "czasownika", "który", "rodzajnik", "określony",
  "cząstkowy", "czastkowy", "pewną", "pewna", "ilość", "ilosc", "rzeczy", "nieokreślonej", "nieokreslonej",
  "przed", "przyimku"
].map(normalizeGlossKey));

const COVERAGE_IGNORED_PROPER_NAMES = new Set(["damian"].map(normalizeGlossKey));

function rangesForSurfaces(text, surfaces) {
  return surfaces.flatMap((surface) => {
    const escaped = escapeRegExp(surface).replace(/['’]/g, "['’]");
    const startsWithWord = /^[\p{L}\p{N}]/u.test(surface);
    const endsWithWord = /[\p{L}\p{N}]$/u.test(surface);
    const pattern = `${startsWithWord ? "(?<![\\p{L}\\p{N}])" : ""}${escaped}${endsWithWord ? "(?![\\p{L}\\p{N}])" : ""}`;
    const matcher = new RegExp(pattern, "giu");
    return [...text.matchAll(matcher)].map((match) => [match.index, match.index + match[0].length]);
  });
}

function isInsideRanges(index, ranges) {
  return ranges.some(([start, end]) => index >= start && index < end);
}

function uniquePush(list, value) {
  if (value && !list.includes(value)) list.push(value);
}

function isHiddenGrammarCoverageToken(token, exercise) {
  const targetGrammar = Array.isArray(exercise.targetGrammar)
    ? exercise.targetGrammar.join(" ")
    : String(exercise.targetGrammar || "");
  const normalized = normalizeGlossKey(token);
  if (/(?:^|\s|,)être(?:\s|,|$)|(?:^|\s|,)etre(?:\s|,|$)/i.test(targetGrammar)) {
    const etreTokens = new Set([
      "suis", "es", "est", "sommes", "etes", "êtes", "sont",
      "jestem", "jesteś", "jesteście", "jesteśmy", "jest", "są"
    ].map(normalizeGlossKey));
    if (etreTokens.has(normalized)) return true;
  }
  if (/(?:^|\s|,)avoir(?:\s|,|$)/i.test(targetGrammar)) {
    const avoirTokens = new Set([
      "ai", "as", "a", "avons", "avez", "ont",
      "mam", "masz", "ma", "mamy", "macie", "mają"
    ].map(normalizeGlossKey));
    if (avoirTokens.has(normalized)) return true;
  }
  if (/(?:^|\s|,)er-verbs-present(?:\s|,|$)/i.test(targetGrammar)) {
    const erTargetTokens = new Set([
      "parle", "parles", "parlons", "parlez", "parlent",
      "aime", "aimes", "aimons", "aimez", "aiment",
      "habite", "habites", "habitons", "habitez", "habitent",
      "regarde", "regardes", "regardons", "regardez", "regardent",
      "travaille", "travailles", "travaillons", "travaillez", "travaillent",
      "étudie", "etudie", "étudies", "etudies", "étudions", "etudions", "étudiez", "etudiez", "étudient", "etudient",
      "mówię", "mowisz", "mówisz", "mówi", "mowimy", "mówimy", "mowicie", "mówicie", "mowia", "mówią",
      "lubię", "lubie", "mieszkam", "studiują", "studiuja"
    ].map(normalizeGlossKey));
    if (erTargetTokens.has(normalized)) return true;
  }
  if (/(?:^|\s|,)negation-ne-pas(?:\s|,|$)/i.test(targetGrammar)) {
    const negationTargetTokens = new Set([
      "ne", "n'", "n’", "pas", "nie",
      "mówię", "mowie", "lubię", "lubie", "jest", "jesteśmy", "jestesmy",
      "mieszkam", "pracujecie"
    ].map(normalizeGlossKey));
    if (negationTargetTokens.has(normalized)) return true;
  }
  if (/(?:^|\s|,)indefinite-articles(?:\s|,|$)/i.test(targetGrammar)) {
    if (new Set(["un", "une", "des"].map(normalizeGlossKey)).has(normalized)) return true;
  }
  if (/(?:^|\s|,)definite-articles(?:\s|,|$)/i.test(targetGrammar)) {
    if (new Set(["le", "la", "l'", "l’", "les"].map(normalizeGlossKey)).has(normalized)) return true;
  }
  if (/(?:^|\s|,)partitive-articles(?:\s|,|$)/i.test(targetGrammar)) {
    if (new Set(["du", "de", "la", "le", "les", "l'", "l’", "des"].map(normalizeGlossKey)).has(normalized)) return true;
  }
  if (/(?:^|\s|,)contracted-forms(?:\s|,|$)/i.test(targetGrammar)) {
    if (new Set(["a", "à", "de", "le", "la", "les", "l'", "l’", "au", "aux", "du", "des", "ze"].map(normalizeGlossKey)).has(normalized)) return true;
  }
  if (/(?:^|\s|,)simple-questions(?:\s|,|$)/i.test(targetGrammar)) {
    const questionsTargetTokens = new Set([
      "est-ce", "que", "qu'", "qu’", "est", "ce", "pas", "n'est-ce", "nest-ce",
      "czy", "pytanie", "gramatycznie", "poprawne", "poprawny",
      "où", "ou", "quand", "comment", "pourquoi",
      "suis", "es", "est", "sommes", "etes", "êtes", "sont",
      "ai", "as", "a", "avons", "avez", "ont",
      "parle", "parles", "parlons", "parlez", "parlent",
      "aime", "aimes", "aimons", "aimez", "aiment",
      "habite", "habites", "habitons", "habitez", "habitent",
      "regarde", "regardes", "regardons", "regardez", "regardent",
      "travaille", "travailles", "travaillons", "travaillez", "travaillent",
      "étudie", "etudie", "étudies", "etudies", "étudions", "etudions", "étudiez", "etudiez", "étndient", "etudient",
      "mówisz", "mówicie", "lubisz", "lubi", "mieszkasz", "mieszkacie", "jesteś", "jesteście", "masz", "macie", "mówi"
    ].map(normalizeGlossKey));
    if (questionsTargetTokens.has(normalized)) return true;
  }
  return false;
}

function stripPromptInstruction(text) {
  const colonIndex = text.indexOf(":");
  return colonIndex >= 0 ? text.slice(colonIndex + 1) : text;
}

function coverageVisibleText(exercise, rawText, options) {
  const text = options.stripInstructions === false ? rawText : stripPromptInstruction(rawText);
  if (!isProductionLikeExercise(exercise) && text.includes("/")) {
    return text.split("/")[0];
  }
  return text;
}

function coverageItemLabel(item) {
  const source = item.surface || item.plText;
  const target = item.translationPl || item.translationFr || item.requiredForm || "";
  return target ? `${source} → ${target}` : source;
}

function collectCoveredItems(exercise, lexicon) {
  const glossItems = resolveGlossItemsForExercise(exercise, lexicon).map((item) => ({
    surface: item.surface,
    label: coverageItemLabel(item),
    kind: "gloss"
  }));
  const lexicalItems = resolveLexicalItemsForExercise(exercise, lexicon).map((item) => ({
    surface: item.plText,
    label: coverageItemLabel(item),
    kind: "lexical"
  }));
  return [...glossItems, ...lexicalItems];
}

export function generateLexiconCoverageReport(exercises, lexicon = [], options = {}) {
  const report = {
    totalExercisesScanned: 0,
    coveredCount: 0,
    missingCount: 0,
    coveredTokens: [],
    missingTokens: [],
    byModule: {},
    byExercise: {}
  };

  for (const exercise of exercises || []) {
    const rawText = visibleExerciseText(exercise);
    const text = coverageVisibleText(exercise, rawText, options);
    if (!text) continue;
    report.totalExercisesScanned += 1;
    const moduleId = exercise.moduleId || "unknown";
    if (!report.byModule[moduleId]) report.byModule[moduleId] = { exercisesScanned: 0, covered: [], missing: [], skippedAsGrammarTarget: [] };
    report.byModule[moduleId].exercisesScanned += 1;
    report.byExercise[exercise.id || `exercise-${report.totalExercisesScanned}`] = {
      moduleId,
      promptText: rawText,
      covered: [],
      missing: [],
      skippedAsGrammarTarget: []
    };

    const coveredItems = collectCoveredItems(exercise, lexicon);
    const coveredSurfaces = coveredItems.map((item) => item.surface).filter(Boolean);
    for (const item of coveredItems) {
      uniquePush(report.coveredTokens, item.label);
      uniquePush(report.byModule[moduleId].covered, item.label);
      uniquePush(report.byExercise[exercise.id || `exercise-${report.totalExercisesScanned}`].covered, item.label);
    }

    const excluded = answerExclusionSet(exercise);
    const coveredRanges = rangesForSurfaces(text, coveredSurfaces);
    const wordPattern = /[\p{L}][\p{L}'’-]*/gu;
    let match;
    while ((match = wordPattern.exec(text)) !== null) {
      const token = match[0];
      const normalized = normalizeGlossKey(token);
      if (!normalized || normalized.length <= 1) continue;
      if (isInsideRanges(match.index, coveredRanges)) continue;
      if (excluded.has(normalized)) continue;
      if (isHiddenGrammarCoverageToken(token, exercise)) {
        uniquePush(report.byModule[moduleId].skippedAsGrammarTarget, token);
        uniquePush(report.byExercise[exercise.id || `exercise-${report.totalExercisesScanned}`].skippedAsGrammarTarget, token);
        continue;
      }
      if (COVERAGE_IGNORED_PROPER_NAMES.has(normalized)) continue;
      if (COVERAGE_STOPWORDS.has(normalized)) continue;
      uniquePush(report.missingTokens, token);
      uniquePush(report.byModule[moduleId].missing, token);
      uniquePush(report.byExercise[exercise.id || `exercise-${report.totalExercisesScanned}`].missing, token);
    }
  }

  report.coveredCount = report.coveredTokens.length;
  report.missingCount = report.missingTokens.length;
  if (options.log !== false) console.debug("[lexicon coverage report]", report);
  return report;
}

function levenshtein(a, b) {
  const matrix = Array.from({ length: a.length + 1 }, (_, row) => [row]);
  for (let column = 1; column <= b.length; column += 1) matrix[0][column] = column;
  for (let row = 1; row <= a.length; row += 1) {
    for (let column = 1; column <= b.length; column += 1) {
      const cost = a[row - 1] === b[column - 1] ? 0 : 1;
      matrix[row][column] = Math.min(
        matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1,
        matrix[row - 1][column - 1] + cost
      );
    }
  }
  return matrix[a.length][b.length];
}

export function lexicalPresenceStatus(userAnswer, lexicalItem) {
  const answer = normalizeLexicalText(userAnswer);
  const required = normalizeLexicalText(lexicalItem.requiredForm);
  if (!required) return { status: "not_checked", tag: null };
  if (answer.includes(required)) return { status: "correct", tag: null };
  const requiredTokens = required.split(" ").filter(Boolean);
  const answerTokens = answer.split(" ").filter(Boolean);
  const contentToken = requiredTokens[requiredTokens.length - 1] || required;
  if (!contentToken) return { status: "not_checked", tag: null };
  const closeToken = answerTokens.find((token) => levenshtein(token, contentToken) <= Math.max(2, Math.ceil(contentToken.length * 0.35)));
  if (closeToken) {
    return {
      status: "almost",
      tag: "lexical_spelling",
      wrongFragment: closeToken,
      correctFragment: lexicalItem.requiredForm
    };
  }
  return {
    status: "wrong",
    tag: "missing_lexical_item",
    wrongFragment: "",
    correctFragment: lexicalItem.requiredForm
  };
}

export function evaluateLexicalItems(exercise, userAnswer) {
  const lexicalItems = exercise.lexicalItems || [];
  if (!lexicalItems.length) {
    return {
      lexicalStatus: "not_checked",
      spellingStatus: "not_checked",
      lexicalErrorTag: null,
      lexicalIssues: []
    };
  }
  const issues = lexicalItems.map((item) => ({ item, ...lexicalPresenceStatus(userAnswer, item) }));
  const wrong = issues.find((issue) => issue.status === "wrong");
  const almost = issues.find((issue) => issue.status === "almost");
  const lexicalStatus = wrong ? "wrong" : almost ? "almost" : "correct";
  const spellingStatus = almost ? "almost" : wrong ? "wrong" : "correct";
  return {
    lexicalStatus,
    spellingStatus,
    lexicalErrorTag: (almost || wrong)?.item?.lexiconId || null,
    lexicalIssues: issues.filter((issue) => issue.status !== "correct" && issue.status !== "not_checked")
  };
}

export function grammarTargetsStatus(exercise, userAnswer) {
  const targets = exercise.grammarTargets || [];
  if (!targets.length) return "not_checked";
  const answer = normalizeAnswer(userAnswer);
  return targets.every((target) => answer.includes(normalizeAnswer(target))) ? "correct" : "wrong";
}
