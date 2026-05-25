import { normalizeAnswer } from "./utils.js";
import { generateLexiconCoverageReport, resolveGlossItemsForExercise, resolveLexicalItemsForExercise } from "./lexicalSupport.js";

function normalizeLeakText(value) {
  return normalizeAnswer(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[„”"().,!?]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function answerCandidates(exercise) {
  return [
    exercise.correctAnswer,
    exercise.expectedAnswer,
    exercise.correction,
    ...(exercise.acceptedAnswers || [])
  ]
    .filter(Boolean)
    .map(normalizeLeakText)
    .filter((answer) => answer.length > 1);
}

function answerTokens(exercise) {
  const stopTokens = new Set(["a"]);
  return answerCandidates(exercise)
    .flatMap((answer) => answer.split(/\s+/))
    .map((token) => token.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ""))
    .filter((token) => token.length > 1 && !stopTokens.has(token));
}

function containsWholeAnswer(text, answer) {
  const escaped = answer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`, "u").test(text);
}

export function hintLeaksAnswer(exercise) {
  const hint = normalizeLeakText(exercise.preAttemptHintPl || "");
  if (!hint) return false;
  if (answerCandidates(exercise).some((answer) => containsWholeAnswer(hint, answer))) return true;
  const mappings = [
    /\b\w+\s*=\s*\w+/,
    /\bpo\s+\w+\s+uzywamy\s+\w+/,
    /\bpoprawnie\s*:/,
    /\bznaczy\s+[\w\s]+/
  ];
  if (mappings.some((pattern) => pattern.test(hint)) && answerTokens(exercise).some((token) => containsWholeAnswer(hint, token))) {
    return true;
  }
  const strictPreAttempt = ["production", "guided", "checkpoint", "fill_blank", "reorder"].includes(exercise.phase) ||
    ["short_answer", "sentence_building", "cloze", "reorder"].includes(exercise.type);
  if (!strictPreAttempt) return false;
  return answerTokens(exercise).some((token) => containsWholeAnswer(hint, token));
}

export function safeFallbackHint(exercise) {
  if (exercise.phase === "recognition" || exercise.type === "multiple_choice") {
    return "Przypomnij sobie znaczenie formy z lekcji.";
  }
  if (exercise.phase === "guided" || String(exercise.promptPl || "").includes("___")) {
    return "Zwróć uwagę na osobę i formę czasownika.";
  }
  if (exercise.phase === "production") {
    return "Zbuduj całe zdanie: osoba + czasownik + reszta.";
  }
  if (exercise.phase === "checkpoint") {
    return "Spróbuj odpowiedzieć bez podpowiedzi.";
  }
  return "Skorzystaj z reguł z lekcji i spróbuj samodzielnie.";
}

export function getSafePreAttemptHint(exercise, debug = false) {
  if (hintLeaksAnswer(exercise)) {
    if (debug) console.warn("[learning] preAttemptHint leaks answer", exercise.id);
    return safeFallbackHint(exercise);
  }
  return exercise.preAttemptHintPl || safeFallbackHint(exercise);
}

export function getPostAttemptExplanation(exercise) {
  return exercise.postAttemptExplanationPl || exercise.miniRulePl || "";
}

function seededShuffle(values) {
  const items = [...values];
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }
  return items;
}

export function shuffleOptionsForExercise(exercise, sessionState) {
  if (exercise.type !== "multiple_choice") return exercise.options || [];
  sessionState.shuffledOptionsByExerciseId = sessionState.shuffledOptionsByExerciseId || {};
  if (!sessionState.shuffledOptionsByExerciseId[exercise.id]) {
    sessionState.shuffledOptionsByExerciseId[exercise.id] = seededShuffle(exercise.options || []);
  }
  return sessionState.shuffledOptionsByExerciseId[exercise.id];
}

function recentAttempts(progressStore, moduleId, limit = 12) {
  return progressStore.getState().attempts
    .filter((attempt) => attempt.moduleId === moduleId)
    .slice(-limit);
}

function streak(attempts, status) {
  let count = 0;
  for (let index = attempts.length - 1; index >= 0; index -= 1) {
    if (attempts[index].status !== status) break;
    count += 1;
  }
  return count;
}

function repeatedErrorTags(attempts) {
  const counts = {};
  for (const attempt of attempts) {
    for (const tag of attempt.errorTags || []) {
      counts[tag] = (counts[tag] || 0) + 1;
    }
  }
  return Object.entries(counts)
    .filter(([, count]) => count >= 2)
    .map(([tag]) => tag);
}

function wasRecentlySeen(exercise, sessionState, distance = 5) {
  const history = sessionState.exerciseHistory || [];
  return history.slice(-distance).includes(exercise.id);
}

export function selectNextExercise(moduleId, sessionState, progressStore, exercises = []) {
  const completed = new Set(sessionState.completedExerciseIds || []);
  const available = exercises.filter((exercise) => !completed.has(exercise.id));
  if (!available.length) return null;

  const recent = recentAttempts(progressStore, moduleId);
  const wrongStreak = streak(recent, "wrong");
  const correctStreak = streak(recent, "correct");
  const repeatedTags = repeatedErrorTags(recent);
  const lastWrongTag = [...recent].reverse().find((attempt) => attempt.status === "wrong")?.errorTags?.[0];
  const targetTag = repeatedTags[0] || lastWrongTag;
  const lastDifficulty = recent.at(-1)?.difficulty || available[0].difficulty || 1;
  let targetDifficulty = lastDifficulty;

  if (correctStreak >= 3) targetDifficulty = Math.min(5, lastDifficulty + 1);
  if (wrongStreak >= 2) targetDifficulty = Math.max(1, lastDifficulty - 1);

  const notRecent = available.filter((exercise) => !wasRecentlySeen(exercise, sessionState));
  const pool = notRecent.length ? notRecent : available;

  if (correctStreak >= 3) {
    const harder = pool.find((exercise) => (exercise.difficulty || 1) >= targetDifficulty);
    if (harder) return harder;
  }

  if (targetTag) {
    const focused = pool.find((exercise) => {
      const grammar = exercise.targetGrammar || [];
      const focus = exercise.errorFocus || exercise.errorTags || [];
      return focus.includes(targetTag) || grammar.includes(targetTag) || (exercise.difficulty || 1) <= targetDifficulty;
    });
    if (focused) return focused;
  }

  return pool.find((exercise) => (exercise.difficulty || 1) >= targetDifficulty) ||
    pool.find((exercise) => (exercise.difficulty || 1) <= targetDifficulty) ||
    pool[0];
}

export function summarizePracticeForAI(moduleId, progressStore) {
  const attempts = recentAttempts(progressStore, moduleId, 20);
  const tags = attempts.flatMap((attempt) => attempt.errorTags || []);
  const tagCounts = tags.reduce((counts, tag) => {
    counts[tag] = (counts[tag] || 0) + 1;
    return counts;
  }, {});
  const difficultTypes = attempts
    .filter((attempt) => attempt.status === "wrong")
    .map((attempt) => attempt.exerciseType)
    .filter(Boolean);
  const easyTypes = attempts
    .filter((attempt) => attempt.status === "correct")
    .map((attempt) => attempt.exerciseType)
    .filter(Boolean);

  return {
    moduleId,
    currentTopic: moduleId,
    masteryScore: progressStore.getModuleProgress(moduleId).masteryScore,
    recentErrorTags: [...new Set(tags)],
    repeatedErrors: Object.entries(tagCounts).filter(([, count]) => count >= 2).map(([tag]) => tag),
    correctStreak: streak(attempts, "correct"),
    wrongStreak: streak(attempts, "wrong"),
    difficultExerciseTypes: [...new Set(difficultTypes)],
    easyExerciseTypes: [...new Set(easyTypes)],
    lastFiveAttemptsSummary: attempts.slice(-5).map((attempt) => ({
      exerciseType: attempt.exerciseType,
      targetGrammar: attempt.targetGrammar,
      difficulty: attempt.difficulty,
      status: attempt.status,
      errorTags: attempt.errorTags || []
    }))
  };
}

export function localPracticeRecommendation(moduleId, progressStore) {
  const summary = summarizePracticeForAI(moduleId, progressStore);
  const recommendedDifficulty = summary.wrongStreak >= 2
    ? 1
    : summary.correctStreak >= 3
      ? 3
      : 2;

  return {
    focusErrorTags: summary.repeatedErrors,
    recommendedDifficulty,
    recommendedExerciseTypes: summary.difficultExerciseTypes,
    reasonPl: summary.repeatedErrors.length
      ? `Powtórz: ${summary.repeatedErrors.join(", ")}.`
      : "Kontynuuj standardową ścieżkę i utrwalaj ostatni materiał."
  };
}

function hasPrompt(exercise) {
  return Boolean(exercise.promptPl || exercise.prompt || exercise.question);
}

function needsAnswer(exercise) {
  return !["matching"].includes(exercise.type);
}

function hasTargetAnswer(exercise) {
  return Boolean(exercise.expectedAnswer || exercise.targetAnswer || exercise.correctAnswer || exercise.answer);
}

function testsGrammar(exercise) {
  return Boolean(
    exercise.targetGrammar?.length ||
    exercise.grammarTargets?.length ||
    ["guided", "production", "checkpoint", "recognition"].includes(exercise.phase)
  );
}

function isPolishProductionPrompt(exercise) {
  const prompt = `${exercise.promptPl || ""} ${exercise.prompt || ""} ${exercise.question || ""}`.toLowerCase();
  return exercise.phase === "production" || prompt.includes("napisz po francusku");
}

function hasVisibleFrenchContext(exercise) {
  const prompt = exercise.promptPl || exercise.prompt || exercise.question || "";
  return /[àâçéèêëîïôùûüœÀÂÇÉÈÊËÎÏÔÙÛÜŒ]|(?:^|\s)(je|j’|j'|tu|il|elle|on|nous|vous|ils|elles|étudiant|professeur|content|contente|contents|contentes|maison|café|livre)(?:\s|\.|$)/iu.test(prompt);
}

function addCoverageIssue(issues, issue) {
  issues.push(issue);
}

export function generateExerciseCoverageReport(exercises = [], modules = {}, options = {}) {
  const includePlannedModules = Boolean(options.includePlannedModules);
  const lexicon = options.lexicon || [];
  const activeExercises = exercises.filter((exercise) => {
    const module = modules[exercise.moduleId];
    if (!module) return true;
    if (module.status === "planned" && !includePlannedModules) return false;
    return module.status === "active" || includePlannedModules;
  });
  const report = {
    totalExercisesScanned: activeExercises.length,
    completeCount: 0,
    incompleteCount: 0,
    byModule: {},
    issues: []
  };

  for (const exercise of activeExercises) {
    const moduleId = exercise.moduleId || "unknown";
    if (!report.byModule[moduleId]) report.byModule[moduleId] = { complete: [], incomplete: [] };
    const before = report.issues.length;
    const issue = (severity, issueCode, message) => addCoverageIssue(report.issues, {
      exerciseId: exercise.id || null,
      moduleId,
      severity,
      issueCode,
      message
    });

    if (!exercise.id) issue("error", "missing_id", "Ćwiczenie nie ma id.");
    if (!exercise.moduleId) issue("error", "missing_module_id", "Ćwiczenie nie ma moduleId.");
    if (!exercise.type) issue("error", "missing_type", "Ćwiczenie nie ma typu.");
    if (!hasPrompt(exercise)) issue("error", "missing_prompt", "Ćwiczenie nie ma promptu.");
    if (exercise.difficulty === undefined || exercise.difficulty === null) issue("warning", "missing_difficulty", "Ćwiczenie nie ma difficulty.");
    if (!exercise.phase) issue("warning", "missing_phase", "Ćwiczenie nie ma phase.");
    if (needsAnswer(exercise) && !hasTargetAnswer(exercise)) issue("error", "missing_target_answer", "Ćwiczenie nie ma expectedAnswer/targetAnswer/correctAnswer.");
    if (testsGrammar(exercise) && !(exercise.targetGrammar || []).length) issue("warning", "missing_target_grammar", "Ćwiczenie nie ma targetGrammar.");
    if (["production", "guided", "checkpoint"].includes(exercise.phase) && !(exercise.grammarTargets || []).length) {
      issue("warning", "missing_grammar_targets", "Ćwiczenie produkcyjne/guided/checkpoint nie ma grammarTargets.");
    }
    if (!exercise.preAttemptHintPl) issue("warning", "missing_pre_hint", "Ćwiczenie nie ma preAttemptHintPl.");
    if (!exercise.postAttemptExplanationPl && !exercise.feedbackCorrectPl && !exercise.feedbackWrongPl) {
      issue("warning", "missing_post_explanation", "Ćwiczenie nie ma postAttemptExplanationPl ani lokalnego feedbacku.");
    }
    if (hintLeaksAnswer(exercise)) issue("error", "hint_leaks_answer", "preAttemptHintPl zdradza odpowiedź.");
    const lexiconCoverage = generateLexiconCoverageReport([exercise], lexicon, { log: false });
    if (isPolishProductionPrompt(exercise) &&
        !resolveLexicalItemsForExercise(exercise, lexicon).length &&
        lexiconCoverage.missingCount > 0) {
      issue("warning", "missing_lexical_support", "Polski prompt produkcyjny ma słownictwo bez lexicalItems ani autoLexical pokrycia.");
    }
    if (!isPolishProductionPrompt(exercise) &&
        hasVisibleFrenchContext(exercise) &&
        !resolveGlossItemsForExercise(exercise, lexicon).length) {
      issue("warning", "missing_gloss_support", "Widoczny francuski kontekst nie ma glossItems ani autoGloss pokrycia.");
    }
    if (lexiconCoverage.missingCount > 0) {
      issue("warning", "missing_lexicon_coverage", `Brak pokrycia leksykonu: ${lexiconCoverage.missingTokens.join(", ")}.`);
    }
    if (exercise.requiresAi || exercise.aiRequired) {
      issue("error", "ai_required_for_validation", "Ćwiczenie wymaga AI do walidacji.");
    }
    if (testsGrammar(exercise) && !(exercise.targetGrammar || []).length && !hasTargetAnswer(exercise)) {
      issue("error", "no_validator_path", "Brakuje danych do lokalnej walidacji.");
    }

    const exerciseComplete = report.issues.length === before;
    if (exerciseComplete) {
      report.completeCount += 1;
      report.byModule[moduleId].complete.push(exercise.id || "(missing id)");
    } else {
      report.incompleteCount += 1;
      report.byModule[moduleId].incomplete.push(exercise.id || "(missing id)");
    }
  }

  console.debug("[exercise coverage report]", report);
  return report;
}
