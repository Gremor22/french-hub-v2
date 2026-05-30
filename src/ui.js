import {
  callAiCoach,
  clearAiCoachCache,
  getAiSettings,
  getAiCooldownUntil,
  isAiCoachEnabled,
  isAiInCooldown,
  saveAiSettings,
  shouldCallAiForExplanation,
  testAiCoachConnection,
  normalizeAiResponse
} from "./aiCoach.js";
import {
  ANKI_METADATA_TYPE_OPTIONS,
  classifyAnkiMetadataSequential,
  confirmedMetadataFromSuggestion,
  formatAnkiClassifierSummaryMessage,
  formatAnkiClassifierUserMessage,
  getAmbiguousAnkiWords,
  isAnkiClassifierInfrastructureError,
  isSafeAiMetadataSuggestion
} from "./ankiMetadataClassifier.js";
import {
  getPostAttemptExplanation,
  getSafePreAttemptHint,
  generateExerciseCoverageReport,
  localPracticeRecommendation,
  shuffleOptionsForExercise
} from "./learningEngine.js";
import { percentage, escapeHtml } from "./utils.js";
import {
  generateLexiconCoverageReport,
  getLexiconEntry,
  resolveGlossItemsForExercise,
  resolveLexicalItemsForExercise,
  wouldRevealTargetGrammar
} from "./lexicalSupport.js";
import { getModuleAccess as resolveModuleAccess } from "./moduleAccess.js";
import {
  deleteCachedAnkiWord,
  extractFieldsFromCards,
  findAnkiCards,
  generateAnkiPracticeSet,
  getAnkiCacheSummary,
  getAnkiPracticeStatusLabelPl,
  getAnkiCardsInfo,
  getAnkiDeckNames,
  getCachedAnkiVocabulary,
  importAnkiCardsToVocab,
  injectIntensiveLeechRetry,
  recordAnkiPracticeAttempt,
  refreshCachedAnkiVocabulary,
  selectIntensiveLeechWords,
  testAnkiConnection,
  updateCachedAnkiWord
} from "./ankiConnect.js";

const PHASE_LABELS = {
  learn: "Lekcja",
  recognition: "Rozpoznawanie",
  guided: "Ćwiczenia z podpowiedzią",
  production: "Produkcja",
  checkpoint: "Checkpoint",
  summary: "Podsumowanie"
};

const FRENCH_CHARS = ["é", "è", "ê", "ë", "à", "â", "ç", "î", "ï", "ô", "ù", "û", "ü", "œ", "É", "È", "À", "Ç", "Œ"];

export function buildExplainErrorPayload(exercise, validation, userAnswer) {
  return {
    task: "explain_error",
    exerciseId: exercise.id,
    promptPl: exercise.promptPl,
    userAnswer,
    correctAnswer: validation.correction || exercise.expectedAnswer || exercise.correctAnswer || "",
    status: validation.finalStatus || validation.status || "wrong",
    spellingStatus: validation.spellingStatus || "not_checked",
    localDiagnosis: validation.structuredDiagnosis?.allowedExplanationPl ||
      validation.structuredDiagnosis?.shortRulePl ||
      validation.messagePl,
    errorTag: validation.errorTags?.[0] || validation.structuredDiagnosis?.errorType || null,
    targetGrammar: exercise.targetGrammar || [],
    structuredDiagnosis: validation.structuredDiagnosis || null
  };
}

export function buildSessionRecommendationPayload(moduleId, sessionSummary, progressStore) {
  const attempts = progressStore.getState().attempts
    .filter((attempt) => attempt.moduleId === moduleId && attempt.status !== "correct")
    .slice(-3)
    .map((attempt) => ({
      promptPl: attempt.promptPl || null,
      userAnswer: attempt.userAnswer || "",
      correctAnswer: attempt.correction || attempt.expectedAnswer || "",
      errorTag: attempt.errorTags?.[0] || null
    }));
  const weakTags = Object.entries(sessionSummary?.weakTags || {});
  return {
    task: "session_recommendation",
    moduleId,
    correctCount: sessionSummary?.correct ?? 0,
    almostCount: sessionSummary?.almost ?? 0,
    wrongCount: sessionSummary?.wrong ?? 0,
    mastery: sessionSummary?.masteryScore ?? 0,
    errorTags: weakTags.map(([tag]) => tag),
    weakestErrorTags: weakTags.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([tag]) => tag),
    recentExamples: attempts
  };
}

export function renderAiExplanationHtml(normalized) {
  const explanation = normalized.explanation || normalized.parsedJson || null;
  const explanationText = explanation?.explanationPl || explanation?.textPl || normalized.textPl;
  const correctionText = explanation?.shortCorrectionPl || "";
  return `
    <h4>Wyjaśnienie AI</h4>
    ${explanationText ? `<p>${escapeHtml(explanationText)}</p>` : ""}
    ${correctionText ? `<p class="muted">${escapeHtml(correctionText)}</p>` : ""}
  `;
}

export function renderAiRecommendationHtml(normalizedInput) {
  let normalized = normalizedInput;
  if (typeof normalizedInput === "string" || !normalizedInput || !normalizedInput.task) {
    normalized = normalizeAiResponse(normalizedInput, "session_recommendation");
  }

  let isRawJson = false;
  const text = normalized.textPl || "";
  if (text.trim().startsWith("{") && text.trim().endsWith("}")) {
    isRawJson = true;
  }
  
  const recommendation = normalized.recommendation || normalized.parsedJson;
  
  if (isRawJson || !recommendation || typeof recommendation !== "object") {
    let parsed = null;
    if (isRawJson) {
      try {
        parsed = JSON.parse(text);
      } catch {}
    }
    
    if (parsed && parsed.reasonPl) {
      return `
        <h3>Analiza AI</h3>
        <p>${escapeHtml(parsed.reasonPl)}</p>
        ${parsed.focusErrorTags?.length ? `<p class="muted">Powtórz: ${escapeHtml(parsed.focusErrorTags.join(", "))}</p>` : ""}
        ${parsed.recommendedDifficulty ? `<p class="muted">Sugerowany poziom: ${escapeHtml(String(parsed.recommendedDifficulty))}</p>` : ""}
        ${parsed.recommendedExerciseTypes?.length ? `<p class="muted">Typy ćwiczeń: ${escapeHtml(parsed.recommendedExerciseTypes.join(", "))}</p>` : ""}
      `;
    }
    
    return `
      <h3>Analiza AI</h3>
      <p>AI przeanalizowało Twoją sesję. Spróbuj powtórzyć ostatnie zagadnienia gramatyczne i słownictwo.</p>
    `;
  }

  return `
    <h3>Analiza AI</h3>
    ${recommendation.reasonPl ? `<p>${escapeHtml(recommendation.reasonPl)}</p>` : ""}
    ${recommendation.focusErrorTags?.length ? `<p class="muted">Powtórz: ${escapeHtml(recommendation.focusErrorTags.join(", "))}</p>` : ""}
    ${recommendation.recommendedDifficulty ? `<p class="muted">Sugerowany poziom: ${escapeHtml(String(recommendation.recommendedDifficulty))}</p>` : ""}
    ${recommendation.recommendedExerciseTypes?.length ? `<p class="muted">Typy ćwiczeń: ${escapeHtml(recommendation.recommendedExerciseTypes.join(", "))}</p>` : ""}
  `;
}

function lockedReason(module, modulesById) {
  if (module.status === "planned") return "Ten moduł jest zaplanowany, ale nie ma jeszcze ćwiczeń.";
  const missing = (module.prerequisites || [])
    .filter((moduleId) => modulesById[moduleId]?.status !== "planned")
    .map((moduleId) => modulesById[moduleId]?.titlePl)
    .filter(Boolean);
  return missing.length ? `Najpierw ukończ: ${missing.join(", ")}` : "Moduł jest zablokowany.";
}

export function insertAtCursor(inputElement, text) {
  if (!inputElement) return;
  const start = inputElement.selectionStart ?? inputElement.value.length;
  const end = inputElement.selectionEnd ?? inputElement.value.length;
  const before = inputElement.value.slice(0, start);
  const after = inputElement.value.slice(end);
  inputElement.value = `${before}${text}${after}`;
  const cursor = start + text.length;
  inputElement.setSelectionRange?.(cursor, cursor);
  inputElement.focus();
}

export function shouldSubmitOnEnter(event, nextButtonVisible = false) {
  if (event.key !== "Enter") return false;
  if (event.target?.tagName === "TEXTAREA" && event.shiftKey) return false;
  return true || nextButtonVisible;
}

export function applyGoDashboardState(appState) {
  appState.currentView = "dashboard";
  appState.currentModuleId = null;
  appState.currentExerciseId = null;
  appState.currentPhase = null;
  return appState;
}

export function getProfileBannerText(profileId) {
  return profileId === "sandbox"
    ? "Sandbox: wszystkie moduły są dostępne do testów. Wyniki nie wpływają na realną naukę."
    : "";
}

export function renderPromptWithLexicalTokens(promptPl, lexicalItems = []) {
  return renderPromptWithSupportTokens(promptPl, lexicalItems, []);
}

export function renderPromptWithGlossTokens(promptPl, glossItems = []) {
  return renderPromptWithSupportTokens(promptPl, [], glossItems);
}

export function renderPromptWithSupportTokens(promptPl, lexicalItems = [], glossItems = []) {
  const tokenSpecs = [
    ...glossItems.map((item) => ({
      kind: "gloss",
      label: item.surface,
      html: `<button type="button" class="gloss-token" data-gloss-id="${escapeHtml(item.lexiconId || item.surface)}" data-surface="${escapeHtml(item.surface)}" tabindex="0" role="button" aria-label="Pokaż znaczenie: ${escapeHtml(item.surface)}">${escapeHtml(item.surface)}</button>`
    })),
    ...lexicalItems.map((item) => ({
      kind: "lexical",
      label: item.plText,
      html: `<button type="button" class="lexical-token" data-lexicon-id="${escapeHtml(item.lexiconId || "")}" data-required-form="${escapeHtml(item.requiredForm || item.translationFr || "")}" tabindex="0" role="button" aria-label="Pokaż słowo: ${escapeHtml(item.plText || "")}">${escapeHtml(item.plText || "")}</button>`
    }))
  ].filter((item) => item.label);

  if (!tokenSpecs.length) return escapeHtml(promptPl);

  let cursor = 0;
  let rendered = "";
  while (cursor < promptPl.length) {
    const matches = tokenSpecs
      .map((spec) => ({ ...spec, index: promptPl.indexOf(spec.label, cursor) }))
      .filter((spec) => spec.index >= 0)
      .sort((a, b) => a.index - b.index || b.label.length - a.label.length);
    const next = matches[0];
    if (!next) {
      rendered += escapeHtml(promptPl.slice(cursor));
      break;
    }
    rendered += escapeHtml(promptPl.slice(cursor, next.index));
    rendered += next.html;
    cursor = next.index + next.label.length;
  }
  return rendered;
}

export function resolveSupportItemsForExercise(exercise, lexicon = [], settings = {}) {
  return {
    lexicalItems: settings.showLexicalSupport !== false
      ? resolveLexicalItemsForExercise(exercise, lexicon)
      : [],
    glossItems: resolveGlossItemsForExercise(exercise, lexicon)
  };
}

export function renderExercisePromptHTML(exercise, lexicon = [], settings = {}) {
  const promptPl = exercise.promptPl || exercise.prompt || "";
  if (settings.disableGlossing) {
    return escapeHtml(promptPl);
  }

  // 1. Resolve gloss and lexical items
  const glossItems = resolveGlossItemsForExercise(exercise, lexicon) || [];
  const lexicalItems = settings.showLexicalSupport !== false
    ? (resolveLexicalItemsForExercise(exercise, lexicon) || [])
    : [];

  // 2. Prepare tokens and filter out any that would reveal target grammar
  const tokenSpecs = [];

  for (const item of glossItems) {
    const entry = getLexiconEntry(lexicon, item.lexiconId);
    
    // Check target grammar reveal
    const checkItem = {
      ...item,
      pos: item.pos || entry?.pos || "",
      translationFr: item.translationFr || entry?.fr || "",
      requiredForm: item.requiredForm || entry?.fr || ""
    };
    if (wouldRevealTargetGrammar(checkItem, exercise)) {
      continue;
    }

    const translation = item.translationPl || entry?.pl?.join(" / ") || "Brak tłumaczenia w leksykonie.";
    const note = item.notePl || entry?.notesPl || "";
    
    tokenSpecs.push({
      kind: "gloss",
      label: item.surface,
      html: `<button type="button" class="gloss-token" data-gloss-id="${escapeHtml(item.lexiconId || item.surface)}" data-surface="${escapeHtml(item.surface)}" data-hint="${escapeHtml(translation)}" ${note ? `data-note="${escapeHtml(note)}"` : ""} tabindex="0" role="button" aria-label="Pokaż znaczenie: ${escapeHtml(item.surface)}">${escapeHtml(item.surface)}</button>`
    });
  }

  for (const item of lexicalItems) {
    const entry = getLexiconEntry(lexicon, item.lexiconId);

    // Check target grammar reveal
    const checkItem = {
      ...item,
      pos: item.pos || entry?.pos || "",
      translationFr: item.translationFr || entry?.fr || "",
      requiredForm: item.requiredForm || entry?.fr || ""
    };
    if (wouldRevealTargetGrammar(checkItem, exercise)) {
      continue;
    }

    const translation = item.translationFr || item.requiredForm || entry?.fr || "";
    const note = item.notePl || entry?.notesPl || "";

    tokenSpecs.push({
      kind: "lexical",
      label: item.plText,
      html: `<button type="button" class="lexical-token" data-lexicon-id="${escapeHtml(item.lexiconId || "")}" data-required-form="${escapeHtml(translation)}" data-hint="${escapeHtml(translation)}" ${note ? `data-note="${escapeHtml(note)}"` : ""} tabindex="0" role="button" aria-label="Pokaż słowo: ${escapeHtml(item.plText || "")}">${escapeHtml(item.plText || "")}</button>`
    });
  }

  const filteredSpecs = tokenSpecs.filter((item) => item.label);

  if (!filteredSpecs.length) {
    return escapeHtml(promptPl);
  }

  let cursor = 0;
  let rendered = "";
  while (cursor < promptPl.length) {
    const matches = filteredSpecs
      .map((spec) => ({ ...spec, index: promptPl.indexOf(spec.label, cursor) }))
      .filter((spec) => spec.index >= 0)
      .sort((a, b) => a.index - b.index || b.label.length - a.label.length);
    const next = matches[0];
    if (!next) {
      rendered += escapeHtml(promptPl.slice(cursor));
      break;
    }
    rendered += escapeHtml(promptPl.slice(cursor, next.index));
    rendered += next.html;
    cursor = next.index + next.label.length;
  }
  return rendered;
}

export function renderExercisePrompt(exercise, lexicon = [], settings = {}) {
  return renderExercisePromptHTML(exercise, lexicon, settings);
}

export function renderPromptLexicalMarkup(promptPl, lexicalItems = [], lexicon = [], enabled = true) {
  if (!enabled) return escapeHtml(promptPl);
  return renderPromptWithLexicalTokens(promptPl, lexicalItems);
}

export class UI {
  constructor({ root, engine, progressStore, grammarDatabase }) {
    this.root = root;
    this.engine = engine;
    this.progressStore = progressStore;
    this.database = grammarDatabase;
    this.settings = getAiSettings();
    this.lastValidation = null;
    this.lastAiState = { called: false, error: null };
    this.activeTextInput = null;
    this.currentLexicalHelp = { used: false, items: [] };
    this.currentGlossHelp = { used: false, items: [] };
    this.currentResolvedGlossItems = [];
    this.ankiState = {
      connected: null,
      decks: [],
      query: "",
      cardIds: [],
      previewCards: [],
      fields: [],
      frenchField: "",
      polishField: "",
      tagsField: "",
      filter: "all",
      message: "",
      practiceExercises: [],
      practiceIndex: 0,
      practiceValidation: null,
      practiceHintShown: false,
      practiceRevealShown: false,
      practiceMessage: "",
      practiceMode: "mixed_review",
      aiSuggestions: [],
      aiClassificationMessage: "",
      aiRejectedSuggestions: [],
      aiClassificationDiagnosticsOpen: false
    };
    this.appState = {
      currentView: "module",
      currentModuleId: this.progressStore.getCurrentModuleId(),
      currentExerciseId: null,
      currentPhase: null
    };
  }

  shouldShowDebug() {
    return this.progressStore.canShowDebugTools() && this.settings.showDebug;
  }

  getModuleAccess(module) {
    return resolveModuleAccess(
      module,
      this.progressStore.getActiveProfileId(),
      this.progressStore,
      this.database.modules,
      this.database.exercisesByModule[module.id] || []
    );
  }

  renderApp() {
    this.root.innerHTML = `
      <header class="app-header">
        <div>
          <p class="eyebrow">French Hub v2</p>
          <h1>Gramatyka francuska od zera</h1>
        </div>
        <nav class="top-nav" aria-label="Główna nawigacja">
          <button data-view="dashboard">Dashboard</button>
          <button data-view="settings">Settings</button>
          <button data-view="anki">Anki</button>
        </nav>
      </header>
      <aside id="profileModeBanner" class="sandbox-banner profile-banner" hidden></aside>
      <main id="view" class="view"></main>
    `;

    this.root.querySelector(".top-nav").addEventListener("click", (event) => {
      const button = event.target.closest("button[data-view]");
      if (!button) return;
      this.renderView(button.dataset.view);
    });
    this.root.addEventListener("click", (event) => {
      const actionTarget = event.target.closest("[data-action]");
      if (!actionTarget) return;
      const action = actionTarget.dataset.action;
      if (action === "go-dashboard") {
        this.goDashboard();
      }
      if (action === "insert-french-char") {
        const input = this.activeTextInput || this.view.querySelector("#answerInput");
        insertAtCursor(input, actionTarget.dataset.char || "");
      }
    });
    document.addEventListener("click", (event) => {
      if (event.target.closest?.(".lexical-token, .gloss-token, .lexical-tooltip, .gloss-tooltip, .lexical-popover")) return;
      this.closeLexicalPopover();
    });
    this.root.addEventListener("mousedown", (event) => {
      if (event.target.closest("[data-action='insert-french-char']")) {
        event.preventDefault();
      }
    });
    this.root.addEventListener("focusin", (event) => {
      if (event.target.matches("input[type='text'], input:not([type]), textarea")) {
        this.activeTextInput = event.target;
      }
    });
    this.root.addEventListener("keydown", (event) => {
      if (this.appState.currentView !== "exercise") return;
      if (!shouldSubmitOnEnter(event, Boolean(this.view.querySelector("#nextBtn")))) return;
      if (event.target?.closest?.("[data-action='insert-french-char']")) return;
      const nextButton = this.view.querySelector("#nextBtn");
      if (nextButton) {
        event.preventDefault();
        nextButton.click();
        return;
      }
      const form = event.target?.closest?.("#exerciseForm");
      if (form && event.target.matches("input, textarea")) {
        event.preventDefault();
        form.requestSubmit();
      }
    });

    this.renderDashboard();
  }

  saveAppState() {
    window.FrenchHubV2AppState = { ...this.appState };
  }

  updateProfileBanner() {
    const banner = this.root.querySelector("#profileModeBanner");
    if (!banner) return;
    const isSandbox = this.progressStore.isSandboxProfile();
    banner.hidden = !isSandbox;
    banner.textContent = getProfileBannerText(this.progressStore.getActiveProfileId());
  }

  goDashboard() {
    applyGoDashboardState(this.appState);
    this.saveAppState();
    console.log("[nav] go-dashboard clicked", this.appState);
    this.renderDashboard();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  renderView(view) {
    this.appState.currentView = view;
    this.saveAppState();
    if (view === "settings") return this.renderSettings();
    if (view === "anki") return this.renderAnki();
    return this.renderDashboard();
  }

  renderCurrentModuleEntry() {
    const module = this.engine.getActiveModule();
    const phase = this.engine.getFirstIncompletePhase(module.id);
    if (phase === "learn") return this.renderLesson();
    if (phase === "summary") return this.renderSessionSummary();
    return this.renderDashboard();
  }

  scrollToViewStart() {
    this.view?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  get view() {
    return this.root.querySelector("#view");
  }

  renderDashboard() {
    this.updateProfileBanner();
    this.appState.currentView = "dashboard";
    this.appState.currentModuleId = null;
    this.appState.currentExerciseId = null;
    this.appState.currentPhase = null;
    this.saveAppState();
    console.log("[render] currentView", this.appState.currentView);
    const module = this.engine.getActiveModule();
    const moduleAccess = this.getModuleAccess(module);
    const isSandbox = this.progressStore.isSandboxProfile();
    const progress = this.progressStore.getModuleProgress(module.id);
    const currentPhase = this.engine.getFirstIncompletePhase(module.id);
    const phaseLabel = PHASE_LABELS[currentPhase];
    const roadmapSections = this.database.roadmapSections || [
      { title: "Moduły", modules: this.database.moduleList || [] }
    ];
    const roadmapMarkup = roadmapSections.map((section) => `
      <section class="roadmap-section">
        <h3>${escapeHtml(section.title)}</h3>
        <div class="module-list" aria-label="${escapeHtml(section.title)}">
          ${section.modules.map((item) => {
        const access = this.getModuleAccess(item);
        const itemProgress = this.progressStore.getModuleProgress(item.id);
        const itemPhase = this.progressStore.getFirstIncompletePhase(item.id);
        const completed = this.progressStore.isModuleCompleted(item.id);
        const active = item.id === module.id;
        const planned = item.status === "planned";
        const available = access.canOpen;
        const statusText = isSandbox
          ? available
            ? access.canPreview ? "Tryb podglądu roboczego" : PHASE_LABELS[itemPhase]
            : access.reason
          : planned
            ? "zaplanowane"
            : completed
              ? `Ukończone / mastery ${percentage(itemProgress.masteryScore)}`
              : available
                ? PHASE_LABELS[itemPhase]
                : access.reason;
        const buttonLabel = isSandbox
          ? access.label
          : planned
            ? "Wkrótce"
            : active
              ? "Aktywny"
              : available
                ? itemPhase === "learn" ? "Rozpocznij" : "Ucz się"
                : "Zablokowane";
        return `
          <article class="module-card ${active ? "active" : ""} ${available ? "" : "locked"}">
            <div>
              <p class="eyebrow">${escapeHtml(item.level || "A0")} ${isSandbox && access.badge ? `<span class="module-badge">${escapeHtml(access.badge)}</span>` : ""}</p>
              <h3>${escapeHtml(item.titlePl)}</h3>
              <p class="muted">${escapeHtml(statusText)}</p>
              <p class="muted">${escapeHtml(item.shortDescription || item.descriptionPl || "")}</p>
              ${isSandbox && access.warning ? `<p class="sandbox-warning">${escapeHtml(access.warning)}</p>` : ""}
            </div>
            <button class="secondary-action" data-module-id="${escapeHtml(item.id)}" ${available ? "" : "disabled"}>
              ${escapeHtml(buttonLabel)}
            </button>
          </article>
        `;
      }).join("")}
        </div>
      </section>
    `).join("");
    const unlockedEtre = this.database.modules.etre && this.progressStore.isModuleUnlocked(this.database.modules.etre, this.database.modules);
    const ankiSummary = getAnkiCacheSummary();

    this.view.innerHTML = `
      <section class="dashboard-grid">
        <article class="panel hero-panel">
          <p class="eyebrow">Dzisiejszy temat</p>
          <h2>${escapeHtml(module.titlePl)}</h2>
          <p class="muted">${escapeHtml(module.titleFr)}</p>
          <p>${escapeHtml(module.descriptionPl)}</p>
          ${isSandbox && moduleAccess.warning ? `<p class="sandbox-warning">${escapeHtml(moduleAccess.warning)}</p>` : ""}
          ${isSandbox && !moduleAccess.readiness.hasCheckpoint ? `<p class="sandbox-warning">Ten moduł nie ma jeszcze checkpointu. Wynik testowy nie oznacza ukończenia.</p>` : ""}
          ${unlockedEtre && module.id === "subject-pronouns" ? `<p class="unlock-note">Odblokowano moduł Être.</p>` : ""}
          <button class="primary-action" id="startBtn">Rozpocznij</button>
        </article>
        <article class="panel">
          <h3>Aktualna faza</h3>
          <p class="phase-pill">${phaseLabel}</p>
          <h3>Postęp modułu</h3>
          <div class="progress-bar" aria-label="Postęp modułu">
            <span style="width: ${percentage(progress.masteryScore)}"></span>
          </div>
          <p class="muted">${percentage(progress.masteryScore)} mastery • ${progress.attempts} prób</p>
        </article>
        <article class="panel anki-summary-panel">
          <p class="eyebrow">Słownictwo</p>
          <h3>Trudne słówka z Anki</h3>
          <p>Zaimportowane: <strong>${ankiSummary.total}</strong> • możliwe do ćwiczenia: <strong>${ankiSummary.practiceable}</strong> • gotowe do zdań: <strong>${ankiSummary.sentenceReady}</strong> • trudne: <strong>${ankiSummary.hard}</strong></p>
          ${ankiSummary.total ? `<p class="muted">Ćwiczenia działają z lokalnej pamięci, także gdy Anki jest zamknięte.</p>` : `<p class="muted">Pobierz karty przez AnkiConnect, aby utworzyć lokalny zestaw słówek.</p>`}
          <div class="button-row">
            <button class="secondary-action" id="openAnkiImportBtn">Pobierz z Anki</button>
            <button class="secondary-action" id="practiceFiveAnkiBtn" ${ankiSummary.total ? "" : "disabled"}>Ćwicz 5 trudnych słówek</button>
            <button class="secondary-action" id="practiceTenAnkiBtn" ${ankiSummary.total ? "" : "disabled"}>Ćwicz 10 mieszanych zdań</button>
            <button class="secondary-action" id="practiceIntensiveLeechBtn" ${ankiSummary.hard ? "" : "disabled"}>Intensywna powtórka trudnych słów</button>
          </div>
        </article>
      </section>
      ${roadmapMarkup}
    `;

    this.view.querySelector("#startBtn").addEventListener("click", () => {
      if (currentPhase === "learn") this.renderLesson();
      else if (currentPhase === "summary") this.renderSessionSummary();
      else this.renderExercise();
    });
    this.view.querySelectorAll("button[data-module-id]").forEach((button) => {
      button.addEventListener("click", () => {
        const nextModuleId = button.dataset.moduleId;
        const nextModule = this.database.modules[nextModuleId];
        const nextAccess = nextModule && this.getModuleAccess(nextModule);
        if (!nextModule || !nextAccess.canOpen) return;
        this.progressStore.setCurrentModule(nextModuleId);
        this.renderCurrentModuleEntry();
      });
    });
    this.view.querySelector("#openAnkiImportBtn")?.addEventListener("click", () => this.renderAnki());
    this.view.querySelector("#practiceFiveAnkiBtn")?.addEventListener("click", () => {
      this.startCachedAnkiPractice(5, "mixed_review");
    });
    this.view.querySelector("#practiceTenAnkiBtn")?.addEventListener("click", () => {
      this.startCachedAnkiPractice(10, "mixed_review");
    });
    this.view.querySelector("#practiceIntensiveLeechBtn")?.addEventListener("click", () => {
      this.startCachedAnkiPractice(0, "intensive_leeches");
    });
    this.scrollToViewStart();
  }

  renderLesson() {
    this.updateProfileBanner();
    this.appState.currentView = "lesson";
    this.appState.currentModuleId = this.engine.getActiveModule().id;
    this.appState.currentExerciseId = null;
    this.appState.currentPhase = "learn";
    this.saveAppState();
    const module = this.engine.getActiveModule();
    const access = this.getModuleAccess(module);
    const sandboxPreview = this.progressStore.isSandboxProfile() && access.canPreview;
    this.view.innerHTML = `
      <section class="lesson-layout">
        <article class="panel lesson-panel">
          <p class="eyebrow">${escapeHtml(module.titleFr)}</p>
          <h2>${escapeHtml(module.titlePl)}</h2>
          <p>${escapeHtml(module.descriptionPl)}</p>
          ${sandboxPreview ? `<p class="sandbox-warning">${escapeHtml(access.warning)}</p>` : ""}
          ${sandboxPreview && !access.readiness.hasCheckpoint ? `<p class="sandbox-warning">Ten moduł nie ma jeszcze checkpointu. Wynik testowy nie oznacza ukończenia.</p>` : ""}
          <h3>Cele</h3>
          <ul class="clean-list">
            ${module.learningGoals.map((goal) => `<li>${escapeHtml(goal)}</li>`).join("")}
          </ul>
          ${module.lesson.sections.map((section) => `
            <h3>${escapeHtml(section.titlePl)}</h3>
            <p>${escapeHtml(section.contentPl)}</p>
          `).join("")}
          ${access.readiness.hasExercises
            ? `<button class="primary-action" id="toExercisesBtn">${sandboxPreview ? "Testuj ćwiczenia robocze" : "Zacznij ćwiczenia"}</button>`
            : `<p class="sandbox-warning">Brak ćwiczeń do testu. Dostępny jest tylko podgląd lekcji.</p>`}
        </article>
        <aside class="side-stack">
          <article class="panel">
            <h3>Przykłady</h3>
            ${module.lesson.examples.map((example) => `
              <div class="example">
                <p class="fr">${escapeHtml(example.fr)}</p>
                <p>${escapeHtml(example.pl)}</p>
                <p class="muted">${escapeHtml(example.notePl)}</p>
              </div>
            `).join("")}
          </article>
          <article class="panel warning-panel">
            <h3>Uwaga</h3>
            ${module.lesson.warnings.map((warning) => `<p>${escapeHtml(warning.textPl)}</p>`).join("")}
          </article>
        </aside>
      </section>
    `;

    this.view.querySelector("#toExercisesBtn")?.addEventListener("click", () => {
      this.engine.startExercises();
      this.renderExercise();
    });
    this.scrollToViewStart();
  }

  renderExercise() {
    this.updateProfileBanner();
    const module = this.engine.getActiveModule();
    const phase = this.engine.getCurrentPhase(module.id);
    const exercise = this.engine.getNextExerciseForCurrentPhase(module.id, phase);
    if (!exercise) {
      this.engine.completePhase(module.id, phase);
      this.renderPhaseSummary();
      return;
    }
    this.appState.currentView = "exercise";
    this.appState.currentModuleId = module.id;
    this.appState.currentExerciseId = exercise.id;
    this.appState.currentPhase = phase;
    this.saveAppState();

    const session = this.progressStore.getCurrentSession();
    const options = shuffleOptionsForExercise(exercise, session || {});
    if (session) this.progressStore.save();
    const preAttemptHint = getSafePreAttemptHint(exercise, true);
    this.currentLexicalHelp = { used: false, items: [] };
    this.currentGlossHelp = { used: false, items: [] };
    const { lexicalItems: resolvedLexicalItems, glossItems: resolvedGlossItems } = resolveSupportItemsForExercise(
      exercise,
      this.database.lexicon || [],
      this.settings
    );
    this.currentResolvedLexicalItems = resolvedLexicalItems;
    this.currentResolvedGlossItems = resolvedGlossItems;
    if (this.shouldShowDebug()) {
      console.debug("[lexical render]", exercise.id, exercise.lexicalItems || []);
      console.debug("[lexical resolver]", {
        exerciseId: exercise.id,
        autoLexicalCount: resolvedLexicalItems.filter((item) => item.source === "auto").length,
        surfaces: resolvedLexicalItems.map((item) => item.plText)
      });
      console.debug("[gloss resolver]", {
        exerciseId: exercise.id,
        manualGlossCount: (exercise.glossItems || []).length,
        autoGlossCount: resolvedGlossItems.filter((item) => item.source === "auto").length,
        surfaces: resolvedGlossItems.map((item) => item.surface)
      });
    }
    const promptHtml = renderExercisePromptHTML(exercise, this.database.lexicon || [], {
      ...this.settings,
      disableGlossing: exercise.type === "multiple_choice"
    });
    const inputMarkup = exercise.type === "multiple_choice"
      ? `<div class="options">${options.map((option, index) => `
          <label class="option">
            <input type="radio" name="answer" value="${escapeHtml(option)}" ${index === 0 ? "checked" : ""}>
            <span>${escapeHtml(option)}</span>
          </label>
        `).join("")}</div>`
      : `
        <input class="answer-input" id="answerInput" autocomplete="off" placeholder="Wpisz odpowiedź">
        ${this.settings.showFrenchKeyboard ? this.renderFrenchKeyboard() : ""}
      `;

    this.view.innerHTML = `
      <section class="exercise-shell">
        <article class="panel exercise-panel">
          <p class="eyebrow">${PHASE_LABELS[exercise.phase]}</p>
          <h2 id="exercisePrompt">${promptHtml}</h2>
          <p>${escapeHtml(exercise.instructionPl)}</p>
          ${preAttemptHint ? `<p class="mini-rule">${escapeHtml(preAttemptHint)}</p>` : ""}
          <form id="exerciseForm">
            ${inputMarkup}
            <button class="primary-action" type="submit">Sprawdź</button>
          </form>
          <div id="feedback" class="feedback" hidden></div>
          <div id="aiFeedback" class="ai-feedback" hidden></div>
        </article>
      </section>
    `;

    this.attachSupportTokenHandlers(exercise);
    this.view.querySelector("#exerciseForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      await this.checkAnswer(exercise);
    });
    this.scrollToViewStart();
  }

  renderPromptWithLexicalItems(exercise) {
    return renderExercisePrompt(exercise, this.database.lexicon || [], this.settings);
  }

  decorateLexicalPrompt(exercise) {
    const prompt = this.view.querySelector("#exercisePrompt");
    const lexicalItems = exercise.lexicalItems || [];
    if (!prompt || this.settings.showLexicalSupport === false || !lexicalItems.length) return;

    const source = exercise.promptPl || "";
    const fragment = document.createDocumentFragment();
    let cursor = 0;

    lexicalItems.forEach((item) => {
      if (!item.plText) return;
      const index = source.indexOf(item.plText, cursor);
      if (index < 0) return;
      if (index > cursor) {
        fragment.append(document.createTextNode(source.slice(cursor, index)));
      }
      const token = document.createElement("button");
      token.type = "button";
      token.className = "lexical-token";
      token.dataset.action = "show-lexical-help";
      token.dataset.lexiconId = item.lexiconId || "";
      token.dataset.requiredForm = item.requiredForm || "";
      token.setAttribute("role", "button");
      token.setAttribute("tabindex", "0");
      token.setAttribute("aria-label", `Pokaż słowo: ${item.plText}`);
      token.textContent = item.plText;
      fragment.append(token);
      cursor = index + item.plText.length;
    });

    if (cursor === 0) return;
    if (cursor < source.length) {
      fragment.append(document.createTextNode(source.slice(cursor)));
    }
    prompt.replaceChildren(fragment);
  }

  attachLexicalTokenHandlers() {
    this.view.querySelectorAll(".lexical-token").forEach((token) => {
      const open = (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.showLexicalHelp(token);
      };
      token.addEventListener("click", open);
      token.addEventListener("mouseenter", () => this.showLexicalHelp(token));
      token.addEventListener("focus", () => this.showLexicalHelp(token));
      token.addEventListener("keydown", (event) => {
        if (!["Enter", " "].includes(event.key)) return;
        open(event);
      });
    });
  }

  attachGlossTokenHandlers(exercise) {
    this.view.querySelectorAll(".gloss-token").forEach((token) => {
      const open = (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.showGlossHelp(token, exercise);
      };
      token.addEventListener("click", open);
      token.addEventListener("mouseenter", () => this.showGlossHelp(token, exercise));
      token.addEventListener("focus", () => this.showGlossHelp(token, exercise));
      token.addEventListener("keydown", (event) => {
        if (!["Enter", " "].includes(event.key)) return;
        open(event);
      });
    });
  }

  attachSupportTokenHandlers(exercise) {
    this.view.querySelectorAll(".gloss-token, .lexical-token").forEach((token) => {
      const open = (event) => {
        event.preventDefault();
        event.stopPropagation();
        this.showSupportTooltip(token, exercise);
      };
      token.addEventListener("click", open);
      token.addEventListener("mouseenter", open);
      token.addEventListener("focus", open);
      token.addEventListener("mouseleave", () => this.closeLexicalPopover());
      token.addEventListener("blur", () => this.closeLexicalPopover());
      token.addEventListener("keydown", (event) => {
        if (!["Enter", " "].includes(event.key)) return;
        open(event);
      });
    });
  }

  showSupportTooltip(button, exercise) {
    const isGloss = button.classList.contains("gloss-token");
    const lexiconId = button.dataset.lexiconId || button.dataset.glossId;
    const surface = button.dataset.surface || button.textContent;
    
    // Usage tracking
    if (isGloss) {
      this.currentGlossHelp.used = true;
      if (lexiconId) {
        this.currentGlossHelp.items = Array.from(new Set([...this.currentGlossHelp.items, lexiconId]));
      }
    } else {
      this.currentLexicalHelp.used = true;
      if (lexiconId) {
        this.currentLexicalHelp.items = Array.from(new Set([...this.currentLexicalHelp.items, lexiconId]));
      }
    }

    this.closeLexicalPopover();
    const popover = document.createElement("div");
    popover.className = isGloss ? "lexical-tooltip gloss-tooltip" : "lexical-tooltip";
    popover.setAttribute("role", "tooltip");

    const lexicon = this.database?.lexicon || [];
    const entry = lexiconId ? getLexiconEntry(lexicon, lexiconId) : null;
    
    let translation = button.dataset.hint;
    let note = button.dataset.note || entry?.notesPl || "";

    if (!translation) {
      // Fallback to original database lookup logic if data-hint is absent (backward compatibility for direct testing of old tooltip methods)
      if (isGloss) {
        const glossItems = (this.currentResolvedGlossItems || []).length
          ? this.currentResolvedGlossItems
          : (exercise ? resolveGlossItemsForExercise(exercise, lexicon) : []);
        const item = glossItems.find((candidate) => (
          (candidate.lexiconId || candidate.surface) === lexiconId && candidate.surface === surface
        )) || glossItems.find((candidate) => (candidate.lexiconId || candidate.surface) === lexiconId);
        translation = item?.translationPl || entry?.pl?.[0] || "Brak tłumaczenia w leksykonie.";
        note = item?.notePl || entry?.notesPl || "";
      } else {
        const currentItems = this.currentResolvedLexicalItems || [];
        const item = currentItems.find((candidate) => (
          candidate.lexiconId === lexiconId && candidate.plText === surface
        )) || currentItems.find((candidate) => candidate.lexiconId === lexiconId);
        translation = item?.translationFr || item?.requiredForm || button.dataset.requiredForm || entry?.fr || "";
        note = item?.notePl || entry?.notesPl || "";
      }
    }

    if (isGloss) {
      popover.innerHTML = `
        <strong>${escapeHtml(surface)} → ${escapeHtml(translation)}</strong>
        ${note ? `<p class="muted">${escapeHtml(note)}</p>` : ""}
      `;
    } else {
      const feminineLabel = entry?.id === "student-etudiant" ? "studentka" : "forma żeńska";
      popover.innerHTML = entry ? `
        <strong>${escapeHtml(surface)} → ${escapeHtml(translation)}</strong>
        ${entry.frFeminine ? `<p>${escapeHtml(feminineLabel)} → ${escapeHtml(entry.frFeminine)}</p>` : ""}
        ${note ? `<p class="muted">${escapeHtml(note)}</p>` : ""}
      ` : `<strong>${escapeHtml(surface)} → ${escapeHtml(translation)}</strong>`;
    }

    document.body.appendChild(popover);
    const rect = button.getBoundingClientRect();
    popover.style.left = `${Math.max(12, rect.left)}px`;
    popover.style.top = `${Math.max(12, rect.bottom + 8)}px`;
  }

  showLexicalHelp(button) {
    const showSupport = this.showSupportTooltip || UI.prototype.showSupportTooltip;
    showSupport.call(this, button, null);
  }

  showGlossHelp(button, exercise) {
    const showSupport = this.showSupportTooltip || UI.prototype.showSupportTooltip;
    showSupport.call(this, button, exercise);
  }

  closeLexicalPopover() {
    document.querySelectorAll(".lexical-tooltip, .lexical-popover").forEach((popover) => popover.remove());
  }

  renderFrenchKeyboard() {
    return `
      <div class="french-keyboard" aria-label="Francuskie znaki">
        ${FRENCH_CHARS.map((char) => `
          <button type="button" class="char-key" data-action="insert-french-char" data-char="${escapeHtml(char)}">${escapeHtml(char)}</button>
        `).join("")}
      </div>
    `;
  }

  getUserAnswer(exercise) {
    if (exercise.type === "multiple_choice") {
      return this.view.querySelector("input[name='answer']:checked")?.value || "";
    }
    return this.view.querySelector("#answerInput")?.value || "";
  }

  async checkAnswer(exercise) {
    this.settings = getAiSettings();
    const userAnswer = this.getUserAnswer(exercise);
    const validation = validateFrenchResponse(exercise, userAnswer, this.database, this.progressStore);
    const postAttemptExplanation = getPostAttemptExplanation(exercise);
    const isEmptyAttempt = validation.errorTags?.includes("empty-answer") ||
      validation.structuredDiagnosis?.errorType === "empty_answer";
    const showPostAttemptExplanation = postAttemptExplanation && !isEmptyAttempt &&
      !(validation.grammarStatus === "correct" && ["missing_lexical_item", "lexical_spelling"].includes(validation.errorTag));
    const metadata = {
      usedHint: Boolean(getSafePreAttemptHint(exercise, false)),
      usedLexicalHelp: this.currentLexicalHelp.used,
      lexicalHelpItems: this.currentLexicalHelp.items,
      usedGlossHelp: this.currentGlossHelp.used,
      glossHelpItems: this.currentGlossHelp.items,
      aiExplanationShown: false
    };
    this.progressStore.recordAttempt(exercise, validation, userAnswer, metadata);
    this.engine.completeCurrentExercise(exercise.id, validation);
    this.lastValidation = validation;
    this.lastAiState = { called: false, error: null };
    this.view.querySelectorAll("#exerciseForm input, #exerciseForm button").forEach((element) => {
      element.disabled = true;
    });

    if (exercise.type === "multiple_choice") {
      const promptEl = this.view.querySelector("#exercisePrompt");
      if (promptEl) {
        promptEl.innerHTML = renderExercisePromptHTML(exercise, this.database.lexicon || [], {
          ...this.settings,
          disableGlossing: false
        });
        this.attachSupportTokenHandlers(exercise);
      }
    }

    const feedback = this.view.querySelector("#feedback");
    const aiFeedback = this.view.querySelector("#aiFeedback");
    const aiReady = isAiCoachEnabled(this.settings);
    const aiCooldown = isAiInCooldown();
    feedback.hidden = false;
    feedback.className = `feedback ${validation.status}`;
    feedback.innerHTML = `
      <strong>${escapeHtml(validation.status === "correct" ? "Dobrze" : validation.status === "almost" ? "Prawie dobrze" : "Jeszcze nie")}</strong>
      <p>${escapeHtml(validation.messagePl)}</p>
      ${validation.grammarStatus && validation.grammarStatus !== validation.status ? `<p class="muted">Gramatyka: ${escapeHtml(validation.grammarStatus)} • Słownictwo: ${escapeHtml(validation.lexicalStatus || "not_checked")}</p>` : ""}
      ${validation.explanationPl && validation.explanationPl !== validation.messagePl ? `<p class="muted">${escapeHtml(validation.explanationPl)}</p>` : ""}
      ${showPostAttemptExplanation ? `<p class="muted">${escapeHtml(postAttemptExplanation)}</p>` : ""}
      ${validation.correction ? `<p class="muted">Poprawna odpowiedź: ${escapeHtml(validation.correction)}</p>` : ""}
      ${aiReady ? `<button class="secondary-action" id="explainMoreBtn" ${aiCooldown ? "disabled" : ""}>${aiCooldown ? "AI dostępne za chwilę" : "Wyjaśnij dokładniej"}</button>` : `<p class="muted">Włącz AI Coach w Settings, aby poprosić o szersze wyjaśnienie.</p>`}
      ${this.shouldShowDebug() ? this.renderDebugBlock(exercise, validation, false, null) : ""}
      <button class="secondary-action" id="nextBtn">Dalej</button>
    `;

    const requestAI = async () => {
      if (!shouldCallAiForExplanation(this.settings, true)) return;
      const button = feedback.querySelector("#explainMoreBtn");
      if (button) button.disabled = true;
      metadata.aiExplanationShown = true;
      const attempt = this.progressStore.getState().attempts.at(-1);
      if (attempt?.exerciseId === exercise.id) {
        attempt.aiExplanationShown = true;
        this.progressStore.save();
      }
      this.lastAiState = { called: true, error: null };
      aiFeedback.hidden = false;
      aiFeedback.innerHTML = `<h4>Wyjaśnienie AI</h4><p>AI przygotowuje wyjaśnienie...</p>`;
      try {
        const normalized = await callAiCoach(buildExplainErrorPayload(exercise, validation, userAnswer), this.settings);
        if (!normalized.ok) throw new Error(normalized.error || "empty_ai_response");
        aiFeedback.innerHTML = renderAiExplanationHtml(normalized);
      } catch (error) {
        console.warn("[ai-coach] explanation unavailable", error);
        this.lastAiState = { called: true, error: error.message };
        const cooldownMessage = getAiCooldownUntil() > Date.now()
          ? "AI chwilowo osiągnęło limit. Spróbuj za minutę. Lokalna nauka działa dalej."
          : "Nie udało się pobrać wyjaśnienia AI. Skorzystaj z lokalnej podpowiedzi.";
        const fallback = validation.structuredDiagnosis?.allowedExplanationPl || postAttemptExplanation || "Pokazuję standardowe wyjaśnienie z walidatora.";
        aiFeedback.innerHTML = `
          <h4>Wyjaśnienie systemu</h4>
          <p>${escapeHtml(cooldownMessage)}</p>
          <p class="muted">${escapeHtml(fallback)}</p>
        `;
      } finally {
        if (button && !isAiInCooldown()) button.disabled = false;
      }
      if (this.shouldShowDebug()) {
        const oldDebug = feedback.querySelector("pre");
        if (oldDebug) oldDebug.outerHTML = this.renderDebugBlock(exercise, validation, this.lastAiState.called, this.lastAiState.error);
      }
    };

    feedback.querySelector("#explainMoreBtn")?.addEventListener("click", () => {
      requestAI();
    });

    feedback.querySelector("#nextBtn").addEventListener("click", () => {
      this.renderExercise();
      this.scrollToViewStart();
    });
  }

  renderDebugBlock(exercise, validationResult, aiCalled, aiError) {
    const session = this.progressStore.getCurrentSession();
    return `<pre>${escapeHtml(JSON.stringify({
      exerciseId: exercise.id,
      phase: exercise.phase,
      completedExerciseIds: session?.completedExerciseIds || [],
      currentSession: session,
      validationResult,
      aiCalled,
      aiError
    }, null, 2))}</pre>`;
  }

  renderPhaseSummary() {
    this.updateProfileBanner();
    this.appState.currentView = "phase-summary";
    this.appState.currentModuleId = this.engine.getActiveModule().id;
    this.appState.currentExerciseId = null;
    this.appState.currentPhase = this.progressStore.getLastPhaseSummary()?.phase || null;
    this.saveAppState();
    const module = this.engine.getActiveModule();
    const summary = this.progressStore.getLastPhaseSummary();
    const weakTags = Object.entries(summary?.errorTags || {});
    const isCheckpoint = summary?.phase === "checkpoint";
    const access = this.getModuleAccess(module);
    const incompleteSandboxPreview = this.progressStore.isSandboxProfile() && access.canPreview && !access.readiness.hasCheckpoint;

    this.view.innerHTML = `
      <section class="exercise-shell">
        <article class="panel summary-panel">
          <p class="eyebrow">${escapeHtml(PHASE_LABELS[summary?.phase] || "Faza")}</p>
          <h2>Faza zakończona</h2>
          <p>To koniec ćwiczeń w tej fazie. Przejdź dalej.</p>
          ${incompleteSandboxPreview ? `<p class="sandbox-warning">Ten moduł nie ma jeszcze checkpointu. Wynik testowy nie oznacza ukończenia.</p>` : ""}
          ${summary?.phase === "checkpoint" ? `<p class="muted">Checkpoint: ${summary.phasePassed ? "zaliczony" : "do powtórki"}.</p>` : ""}
          <div class="summary-stats">
            <span>Poprawne: <strong>${summary?.correctCount ?? 0}</strong></span>
            <span>Prawie poprawne: <strong>${summary?.almostCount ?? 0}</strong></span>
            <span>Błędne: <strong>${summary?.wrongCount ?? 0}</strong></span>
          </div>
          <h3>Słabe punkty</h3>
          ${weakTags.length
            ? `<ul class="clean-list">${weakTags.map(([tag, count]) => `<li>${escapeHtml(tag)} (${count})</li>`).join("")}</ul>`
            : `<p class="muted">Brak zapisanych błędów w tej fazie.</p>`}
          <button class="primary-action" id="continuePhaseBtn">${isCheckpoint ? "Zobacz podsumowanie sesji" : "Przejdź dalej"}</button>
        </article>
      </section>
    `;

    this.view.querySelector("#continuePhaseBtn").addEventListener("click", () => {
      const nextPhase = this.engine.advanceToNextPhase(module.id);
      if (nextPhase === "summary") this.renderSessionSummary();
      else this.renderExercise();
      this.scrollToViewStart();
    });
    this.scrollToViewStart();
  }

  renderSessionSummary() {
    this.updateProfileBanner();
    this.settings = getAiSettings();
    this.appState.currentView = "summary";
    this.appState.currentModuleId = this.progressStore.getLastSessionSummary()?.moduleId || this.engine.getActiveModule().id;
    this.appState.currentExerciseId = null;
    this.appState.currentPhase = "summary";
    this.saveAppState();
    const summary = this.progressStore.getLastSessionSummary();
    const weakTags = Object.entries(summary?.weakTags || {});
    const moduleId = summary?.moduleId || this.engine.getActiveModule().id;
    const recommendation = localPracticeRecommendation(moduleId, this.progressStore);
    const mastery = this.progressStore.analyzeModuleMastery(moduleId);
    const decision = this.progressStore.getSummaryDecision(moduleId);
    const moduleAttempts = this.progressStore.getState().attempts.filter((attempt) => attempt.moduleId === moduleId);
    const lexicalReview = Array.from(new Set(moduleAttempts.map((attempt) => attempt.lexicalErrorTag).filter(Boolean)));
    const lexicalHelp = Array.from(new Set(moduleAttempts.flatMap((attempt) => attempt.lexicalHelpItems || [])));
    const glossHelp = Array.from(new Set(moduleAttempts.flatMap((attempt) => attempt.glossHelpItems || [])));
    const summaryAccess = this.getModuleAccess(this.database.modules[moduleId] || this.engine.getActiveModule());

    this.view.innerHTML = `
      <section class="exercise-shell">
        <article class="panel summary-panel">
          <p class="eyebrow">Podsumowanie</p>
          <h2>Dzisiejsza sesja zakończona</h2>
          ${this.progressStore.isSandboxProfile() && summaryAccess.canPreview ? `<p class="sandbox-warning">To podsumowanie testowe modułu roboczego. Nie certyfikuje modułu ani nie wpływa na naukę Damiana.</p>` : ""}
          <p>Ćwiczone: ${escapeHtml(summary?.practiced || this.engine.getActiveModule().titlePl)}</p>
          <div class="summary-stats">
            <span>Poprawne: <strong>${summary?.correct ?? 0}</strong></span>
            <span>Prawie poprawne: <strong>${summary?.almost ?? 0}</strong></span>
            <span>Błędne: <strong>${summary?.wrong ?? 0}</strong></span>
          </div>
          <p>Wynik mastery: ${percentage(summary?.masteryScore || 0)}</p>
          <h3>Co wymaga powtórki</h3>
          <p class="muted">Gramatyka do powtórki:</p>
          ${mastery.weakErrorTags.length
            ? `<ul class="clean-list">${mastery.weakErrorTags.map((item) => `<li>${escapeHtml(item.tag)} (${item.count})${item.priority ? " — priorytet" : ""}</li>`).join("")}</ul>`
            : weakTags.length
              ? `<ul class="clean-list">${weakTags.map(([tag, count]) => `<li>${escapeHtml(tag)} (${count})</li>`).join("")}</ul>`
            : `<p class="muted">Nie ma mocnych sygnałów błędu. Warto wrócić dla utrwalenia.</p>`}
          <p class="muted">Słownictwo do powtórki:</p>
          ${lexicalReview.length
            ? `<ul class="clean-list">${lexicalReview.map((id) => `<li>${escapeHtml(getLexiconEntry(this.database.lexicon, id)?.fr || id)}</li>`).join("")}</ul>`
            : `<p class="muted">Brak zapisanych problemów słownikowych.</p>`}
          ${glossHelp.length ? `
            <p class="muted">Francuskie słowa kliknięte dla znaczenia:</p>
            <ul class="clean-list">${glossHelp.map((id) => {
              const entry = getLexiconEntry(this.database.lexicon, id);
              return `<li>${escapeHtml(entry ? `${entry.fr} (${entry.pl?.join("/") || ""})` : id)}</li>`;
            }).join("")}</ul>
          ` : ""}
          ${lexicalHelp.length ? `
            <p class="muted">Polskie słowa kliknięte dla tłumaczenia:</p>
            <ul class="clean-list">${lexicalHelp.map((id) => {
              const entry = getLexiconEntry(this.database.lexicon, id);
              return `<li>${escapeHtml(entry ? `${entry.pl?.join("/") || ""} (${entry.fr})` : id)}</li>`;
            }).join("")}</ul>
          ` : ""}
          <h3>Sugerowana decyzja</h3>
          <p><strong>${escapeHtml(decision.labelPl)}</strong></p>
          <p class="muted">${escapeHtml(decision.reasonPl)}</p>
          <h3>Kiedy wrócić</h3>
          <p>${escapeHtml(summary?.revisitHintPl || "Wróć do tematu jutro.")}</p>
          <h3>Sugestia następnej sesji</h3>
          <p>${escapeHtml(recommendation.reasonPl)}</p>
          <p class="muted">Poziom następnych ćwiczeń: ${escapeHtml(recommendation.recommendedDifficulty >= 3 ? "trudniejsze" : recommendation.recommendedDifficulty === 2 ? "średnie" : "łatwe")}</p>
          <p class="muted" id="coachRecommendation">Sugestia systemu: ${escapeHtml(recommendation.focusErrorTags.length ? `Powtórz: ${recommendation.focusErrorTags.join(", ")}` : "Kontynuuj standardową ścieżkę.")}</p>
          ${isAiCoachEnabled(this.settings) ? `<button class="secondary-action" id="askAiSessionBtn" ${isAiInCooldown() ? "disabled" : ""}>${isAiInCooldown() ? "AI dostępne za chwilę" : "Poproś AI o analizę sesji"}</button>` : `<p class="muted">Włącz AI Coach w Settings, aby poprosić o analizę sesji.</p>`}
          <button class="primary-action" data-action="go-dashboard">Wróć do dashboardu</button>
        </article>
      </section>
    `;

    this.view.querySelector("#askAiSessionBtn")?.addEventListener("click", () => {
      this.requestAiSessionRecommendation(moduleId);
    });
    this.scrollToViewStart();
  }

  async requestAiSessionRecommendation(moduleId) {
    const target = this.view.querySelector("#coachRecommendation");
    if (!target) return;
    const button = this.view.querySelector("#askAiSessionBtn");
    if (button) button.disabled = true;
    const summary = this.progressStore.getLastSessionSummary();
    target.textContent = "AI analizuje sesję...";
    try {
      const normalized = await callAiCoach(buildSessionRecommendationPayload(moduleId, summary, this.progressStore), this.settings);
      if (!normalized.ok) throw new Error(normalized.error || "empty_ai_response");
      target.innerHTML = renderAiRecommendationHtml(normalized);
    } catch (error) {
      console.warn("[ai-coach] unavailable", error);
      target.textContent = getAiCooldownUntil() > Date.now()
        ? "AI chwilowo osiągnęło limit. Spróbuj za minutę. Lokalna nauka działa dalej."
        : "AI coach jest niedostępny, używam lokalnego systemu powtórek.";
    } finally {
      if (button && !isAiInCooldown()) button.disabled = false;
    }
  }

  renderSettings() {
    this.updateProfileBanner();
    this.settings = getAiSettings();
    const activeProfileId = this.progressStore.getActiveProfileId();
    const isSandbox = this.progressStore.isSandboxProfile();
    this.view.innerHTML = `
      <section class="settings-grid">
        <article class="panel">
          <h2>Settings</h2>
          <h3>Profile</h3>
          <label class="field-label">
            Active profile
            <select id="activeProfileId">
              ${this.progressStore.getProfiles().map((profile) => `
                <option value="${escapeHtml(profile.id)}" ${profile.id === activeProfileId ? "selected" : ""}>${escapeHtml(profile.label)}</option>
              `).join("")}
            </select>
          </label>
          <p class="field-hint">${isSandbox
            ? "Sandbox służy do testowania. Wszystkie moduły z danymi są dostępne, a wyniki nie wpływają na postęp Damiana."
            : "Damian to profil realnej nauki. Reset wymaga potwierdzenia, a debug jest domyślnie wyłączony."}</p>
          <h3>AI Coach</h3>
          <label class="setting-row">
            <span>Enable AI Coach</span>
            <input id="aiCoachEnabled" type="checkbox" ${this.settings.aiCoachEnabled ? "checked" : ""}>
          </label>
          <label class="field-label">
            Provider
            <select id="aiProvider">
              <option value="none" ${this.settings.aiProvider === "none" ? "selected" : ""}>none</option>
              <option value="openrouter" ${this.settings.aiProvider === "openrouter" ? "selected" : ""}>openrouter</option>
              <option value="gemini" ${this.settings.aiProvider === "gemini" ? "selected" : ""}>gemini</option>
              <option value="groq" ${this.settings.aiProvider === "groq" ? "selected" : ""}>groq</option>
            </select>
          </label>
          <label class="field-label">
            API key
            <input id="aiApiKey" type="password" value="${escapeHtml(this.settings.aiApiKey)}" autocomplete="off">
          </label>
          <label class="field-label">
            Model
            <input id="aiModel" value="${escapeHtml(this.settings.aiModel)}" placeholder="np. openai/gpt-4o-mini, gemini-1.5-flash, llama-3.1-8b-instant">
          </label>
          <p class="field-hint">AI Coach jest opcjonalny. Poprawność odpowiedzi sprawdza lokalny walidator. AI służy tylko do wyjaśnień i sugestii nauki.</p>
          <p class="field-hint">AI jest opcjonalne i działa tylko po kliknięciu. Aplikacja oszczędza tokeny: wysyła krótkie podsumowania, cache'uje odpowiedzi i nie używa AI do sprawdzania poprawności.</p>
          <label class="setting-row">
            <span>Pokaż debug walidacji</span>
            <input id="showDebug" type="checkbox" ${this.settings.showDebug && isSandbox ? "checked" : ""} ${isSandbox ? "" : "disabled"}>
          </label>
          <label class="setting-row">
            <span>Pokaż francuską klawiaturę</span>
            <input id="showFrenchKeyboard" type="checkbox" ${this.settings.showFrenchKeyboard !== false ? "checked" : ""}>
          </label>
          <label class="setting-row">
            <span>Pokazuj klikalne słownictwo pomocnicze</span>
            <input id="showLexicalSupport" type="checkbox" ${this.settings.showLexicalSupport !== false ? "checked" : ""}>
          </label>
          <div class="button-row">
            <button class="primary-action" id="saveSettingsBtn">Zapisz</button>
            <button class="secondary-action" id="testAiCoachBtn">Test connection</button>
            ${this.progressStore.isSandboxProfile() || this.shouldShowDebug() ? `<button class="secondary-action" id="clearAiCacheBtn">Wyczyść cache AI</button>` : ""}
            <button class="secondary-action" id="runTestsBtn">Uruchom testy walidacji</button>
            ${this.shouldShowDebug() ? `<button class="secondary-action" id="lexiconCoverageBtn">Raport pokrycia leksykonu</button>` : ""}
            ${this.shouldShowDebug() ? `<button class="secondary-action" id="exerciseCoverageBtn">Raport pokrycia ćwiczeń</button>` : ""}
            <button class="secondary-action danger-action" id="resetSubjectPronounsBtn">Resetuj postęp modułu Zaimki osobowe</button>
            <button class="secondary-action danger-action" id="resetActiveProfileBtn">Resetuj aktywny profil</button>
          </div>
          <div id="settingsOutput" class="feedback neutral" hidden></div>
        </article>
        ${this.renderAnkiManagementMarkup(false)}
      </section>
    `;

    this.view.querySelector("#activeProfileId").addEventListener("change", (event) => {
      this.progressStore.setActiveProfile(event.target.value);
      this.showSettingsOutput(`Aktywny profil: ${this.progressStore.getActiveProfileLabel()}.`);
      this.renderSettings();
    });

    this.view.querySelector("#saveSettingsBtn").addEventListener("click", () => {
      this.settings = this.readSettingsForm();
      saveAiSettings(this.settings);
      console.debug("[AI Coach settings]", {
        enabled: this.settings.aiCoachEnabled,
        provider: this.settings.aiProvider,
        hasApiKey: Boolean(this.settings.aiApiKey),
        model: this.settings.aiModel
      });
      this.showSettingsOutput("Ustawienia zapisane.");
    });

    this.view.querySelector("#testAiCoachBtn")?.addEventListener("click", async () => {
      this.settings = getAiSettings();
      try {
        const normalized = await testAiCoachConnection(this.settings);
        if (!normalized.ok) throw new Error(normalized.error || "empty_ai_response");
        this.showSettingsOutput("AI Coach odpowiada.");
      } catch (error) {
        console.warn("[ai-coach] test connection failed", error);
        this.showSettingsOutput("Nie udało się połączyć z AI Coach. Sprawdź provider, model albo API key.");
      }
    });

    this.view.querySelector("#clearAiCacheBtn")?.addEventListener("click", () => {
      const removed = clearAiCoachCache();
      this.showSettingsOutput(`Wyczyszczono wpisy cache AI: ${removed}.`);
    });

    this.view.querySelector("#runTestsBtn").addEventListener("click", async () => {
      const validatorResults = await (window.runValidatorTests?.() || []);
      const lessonResults = await (window.runLessonEngineTests?.() || []);
      const aiResults = await (window.runAITutorTests?.() || []);
      const ankiResults = await (window.runAnkiConnectTests?.() || []);
      const adaptiveResults = await (window.runAdaptiveTests?.() || []);
      const results = [
        ...validatorResults,
        ...lessonResults,
        ...aiResults,
        ...ankiResults,
        ...adaptiveResults
      ];
      const passed = results?.filter((test) => test.pass).length ?? 0;
      const failed = results.filter((test) => !test.pass).map((test) => test.name).join(", ");
      this.showSettingsOutput(`Testy walidacji: ${passed}/${results?.length ?? 0} zaliczone.${failed ? ` Nie przeszły: ${failed}` : ""}`);
    });

    this.view.querySelector("#lexiconCoverageBtn")?.addEventListener("click", () => {
      this.renderLexiconCoverageReport();
    });

    this.view.querySelector("#exerciseCoverageBtn")?.addEventListener("click", () => {
      this.renderExerciseCoverageReport();
    });

    this.view.querySelector("#resetSubjectPronounsBtn").addEventListener("click", () => {
      if (!this.progressStore.canResetFreely()) {
        const confirmed = window.confirm("Resetujesz realny postęp profilu Damian dla modułu Zaimki osobowe. Kontynuować?");
        if (!confirmed) return;
      }
      this.progressStore.resetModule("subject-pronouns");
      this.showSettingsOutput("Postęp modułu Zaimki osobowe został zresetowany.");
      this.renderLesson();
    });

    this.view.querySelector("#resetActiveProfileBtn").addEventListener("click", () => {
      if (!this.progressStore.canResetFreely()) {
        const confirmed = window.confirm("Resetujesz cały realny postęp profilu Damian. Tej operacji nie można łatwo cofnąć. Kontynuować?");
        if (!confirmed) return;
      }
      const label = this.progressStore.getActiveProfileLabel();
      this.progressStore.resetActiveProfile();
      this.showSettingsOutput(`Profil ${label} został zresetowany.`);
      this.renderSettings();
    });
    this.attachAnkiControlHandlers("settings");
    this.scrollToViewStart();
  }

  readSettingsForm() {
    return {
      aiCoachEnabled: this.view.querySelector("#aiCoachEnabled").checked,
      aiProvider: this.view.querySelector("#aiProvider").value,
      aiApiKey: this.view.querySelector("#aiApiKey").value.trim(),
      aiModel: this.view.querySelector("#aiModel").value.trim(),
      showDebug: this.progressStore.canShowDebugTools() && this.view.querySelector("#showDebug").checked,
      showFrenchKeyboard: this.view.querySelector("#showFrenchKeyboard").checked,
      showLexicalSupport: this.view.querySelector("#showLexicalSupport").checked
    };
  }

  showSettingsOutput(message) {
    const output = this.view.querySelector("#settingsOutput");
    output.hidden = false;
    output.textContent = message;
  }

  showSettingsHtml(html) {
    const output = this.view.querySelector("#settingsOutput");
    output.hidden = false;
    output.innerHTML = html;
  }

  renderLexiconCoverageReport() {
    const allExercises = Object.values(this.database.exercisesByModule || {}).flat();
    const activeExercises = allExercises.filter((exercise) => this.database.modules?.[exercise.moduleId]?.status === "active");
    const report = generateLexiconCoverageReport(activeExercises, this.database.lexicon || []);
    const moduleRows = Object.entries(report.byModule).map(([moduleId, data]) => `
      <li>
        <strong>${escapeHtml(moduleId)}</strong>:
        ćwiczenia ${data.exercisesScanned},
        pokryte ${data.covered.length},
        brakujące ${data.missing.length}${data.missing.length ? ` — ${escapeHtml(data.missing.join(", "))}` : ""}
        ${data.skippedAsGrammarTarget?.length ? `<br><span class="muted">Pominięte jako target gramatyczny: ${escapeHtml(data.skippedAsGrammarTarget.join(", "))}</span>` : ""}
      </li>
    `).join("");
    const exerciseRows = Object.entries(report.byExercise).filter(([, data]) => data.missing.length).slice(0, 20).map(([exerciseId, data]) => `
      <li>
        <strong>${escapeHtml(exerciseId)}</strong>
        <span class="muted">${escapeHtml(data.promptText)}</span><br>
        Brakujące: ${escapeHtml(data.missing.join(", "))}
        ${data.skippedAsGrammarTarget?.length ? `<br><span class="muted">Pominięte jako target gramatyczny: ${escapeHtml(data.skippedAsGrammarTarget.join(", "))}</span>` : ""}
      </li>
    `).join("");
    this.showSettingsHtml(`
      <strong>Raport pokrycia leksykonu</strong>
      <p>Przeskanowane ćwiczenia: ${report.totalExercisesScanned}. Pokryte tokeny: ${report.coveredCount}. Brakujące tokeny: ${report.missingCount}.</p>
      <ul>${moduleRows || "<li>Brak danych.</li>"}</ul>
      ${exerciseRows ? `<h4>Braki według ćwiczeń</h4><ul>${exerciseRows}</ul>` : "<p>Brak brakujących tokenów w aktywnych ćwiczeniach.</p>"}
    `);
  }

  renderExerciseCoverageReport() {
    const allExercises = Object.values(this.database.exercisesByModule || {}).flat();
    const activeExercises = allExercises.filter((exercise) => this.database.modules?.[exercise.moduleId]?.status === "active");
    const report = generateExerciseCoverageReport(activeExercises, this.database.modules || {}, {
      lexicon: this.database.lexicon || [],
      includePlannedModules: false
    });
    const moduleRows = Object.entries(report.byModule).map(([moduleId, data]) => `
      <li>
        <strong>${escapeHtml(moduleId)}</strong>:
        kompletne ${data.complete.length},
        niekompletne ${data.incomplete.length}
      </li>
    `).join("");
    const issueRows = report.issues.slice(0, 40).map((issue) => `
      <li>
        <strong>${escapeHtml(issue.severity.toUpperCase())}</strong>
        ${escapeHtml(issue.moduleId)} / ${escapeHtml(issue.exerciseId || "(brak id)")}:
        <code>${escapeHtml(issue.issueCode)}</code>
        ${escapeHtml(issue.message)}
      </li>
    `).join("");
    this.showSettingsHtml(`
      <strong>Raport pokrycia ćwiczeń</strong>
      <p>Przeskanowane ćwiczenia: ${report.totalExercisesScanned}. Kompletne: ${report.completeCount}. Niekompletne: ${report.incompleteCount}.</p>
      <ul>${moduleRows || "<li>Brak danych.</li>"}</ul>
      ${issueRows ? `<h4>Problemy</h4><ul>${issueRows}</ul>` : "<p>Brak problemów w aktywnych ćwiczeniach.</p>"}
    `);
  }

  renderAnki() {
    this.updateProfileBanner();
    this.appState.currentView = "anki";
    this.saveAppState();
    this.view.innerHTML = `
      <section class="anki-layout">
        ${this.renderAnkiManagementMarkup(true)}
      </section>
    `;
    this.attachAnkiControlHandlers("anki");
    this.scrollToViewStart();
  }

  renderAnkiManagementMarkup(includeVocabularyList) {
    const summary = getAnkiCacheSummary();
    const statusText = this.ankiState.connected === true
      ? "AnkiConnect połączone."
      : this.ankiState.connected === false
        ? "Anki nie jest połączone, ale możesz ćwiczyć wcześniej zaimportowane słówka."
        : "AnkiConnect jest potrzebne tylko do importu i odświeżania.";
    const options = (field, value) => this.ankiState.fields.map((name) => `
      <option value="${escapeHtml(name)}" ${name === value ? "selected" : ""}>${escapeHtml(name)}</option>
    `).join("");
    const cardsPreview = this.ankiState.previewCards.slice(0, 20).map((card) => `
      <li><strong>${escapeHtml(String(card.deckName || ""))}</strong> — ${escapeHtml(Object.values(card.fields || {}).map((item) => item?.value || "").join(" | ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim())}</li>
    `).join("");
    const allWords = getCachedAnkiVocabulary();
    const ambiguousCount = getAmbiguousAnkiWords(allWords).length;
    const aiReady = isAiCoachEnabled(this.settings);
    const filteredWords = allWords.filter((word) => {
      if (this.ankiState.filter === "hard") return word.knownStatus === "hard" || word.difficulty === "hard";
      if (this.ankiState.filter === "sentence-ready") return word.practiceStatus === "sentence-ready";
      if (this.ankiState.filter === "recognition-only") return word.practiceStatus === "recognition-only";
      if (this.ankiState.filter === "needs-review") return word.practiceStatus === "needs-review";
      if (this.ankiState.filter === "invalid") return word.practiceStatus === "invalid";
      if (this.ankiState.filter === "incomplete") return word.practiceStatus === "recognition-only" || word.practiceStatus === "needs-review";
      if (this.ankiState.filter === "known") return word.knownStatus === "known";
      if (this.ankiState.filter === "recently-wrong") return (word.wrongCount || 0) > 0;
      return true;
    });
    const wordRows = filteredWords.map((word) => `
      <tr data-anki-word-id="${escapeHtml(word.id)}">
        <td>${escapeHtml(word.fr)}</td>
        <td>${escapeHtml(word.pl)}</td>
        <td>
          <select data-anki-edit="type">
            ${ANKI_METADATA_TYPE_OPTIONS.map(([value, label]) => `<option value="${value}" ${word.type === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </td>
        <td>
          <select data-anki-edit="gender">
            <option value="" ${!word.gender ? "selected" : ""}>-</option>
            <option value="m" ${word.gender === "m" ? "selected" : ""}>m</option>
            <option value="f" ${word.gender === "f" ? "selected" : ""}>f</option>
          </select>
        </td>
        <td>
          <select data-anki-edit="verbGroup" ${word.type === "verb" ? "" : "disabled"} aria-label="Grupa czasownika ${escapeHtml(word.fr)}">
            <option value="" ${!word.verbGroup ? "selected" : ""}>-</option>
            <option value="er" ${word.verbGroup === "er" ? "selected" : ""}>regularny -er</option>
            <option value="irregular-or-unknown" ${word.verbGroup === "irregular-or-unknown" ? "selected" : ""}>nieregularny / nieznana grupa</option>
          </select>
        </td>
        <td><input data-anki-edit="plural" value="${escapeHtml(word.plural || "")}" aria-label="Liczba mnoga ${escapeHtml(word.fr)}"></td>
        <td>${escapeHtml(getAnkiPracticeStatusLabelPl(word))}</td>
        <td class="anki-actions">
          <button class="icon-action" data-anki-action="save-word" title="Zapisz metadane">Zapisz</button>
          <button class="icon-action" data-anki-action="mark-hard" title="Oznacz jako trudne">Trudne</button>
          <button class="icon-action" data-anki-action="mark-known" title="Oznacz jako znane">Znane</button>
          <button class="icon-action danger-action" data-anki-action="delete-word" title="Usuń wyłącznie z French Hub">Usuń</button>
        </td>
      </tr>
    `).join("");
    const aiSuggestionRows = (this.ankiState.aiSuggestions || []).map((entry) => `
      <tr data-ai-suggestion-id="${escapeHtml(entry.suggestion.id)}">
        <td>${escapeHtml(entry.suggestion.fr)}</td>
        <td>${escapeHtml(entry.suggestion.type)}${entry.suggestion.verbGroup ? ` / ${escapeHtml(entry.suggestion.verbGroup)}` : ""}${entry.suggestion.gender ? ` / ${escapeHtml(entry.suggestion.gender)}` : ""}</td>
        <td>${entry.suggestion.confidence != null ? `${Math.round(entry.suggestion.confidence * 100)}%` : "—"}</td>
        <td>${escapeHtml(entry.suggestion.reasonPl || "")}</td>
        <td class="anki-actions">
          <button class="icon-action" data-ai-suggestion-action="approve">Zatwierdź</button>
          <button class="icon-action" data-ai-suggestion-action="reject">Odrzuć</button>
        </td>
      </tr>
    `).join("");
    return `
      <article class="panel anki-panel">
        <p class="eyebrow">Lokalny import, tylko odczyt</p>
        <h2>AnkiConnect / trudne słówka</h2>
        <p class="field-hint">Karty są pobierane tylko do lokalnej pamięci French Hub. Aplikacja nie zmienia kart w Anki i nie wysyła słówek do AI.</p>
        <p class="muted">${escapeHtml(statusText)}</p>
        <div class="anki-metrics">
          <span>Zaimportowane: <strong>${summary.total}</strong></span>
          <span>Możliwe do ćwiczenia: <strong>${summary.practiceable}</strong></span>
          <span>Gotowe do zdań: <strong>${summary.sentenceReady}</strong></span>
          <span>Tylko słownictwo: <strong>${summary.recognitionOnly}</strong></span>
          <span>Do sprawdzenia: <strong>${summary.needsReview}</strong></span>
          <span>Nieprawidłowe: <strong>${summary.invalid}</strong></span>
          <span>Trudne: <strong>${summary.hard}</strong></span>
        </div>
        ${summary.lastSyncedAt ? `<p class="field-hint">Ostatnia synchronizacja: ${escapeHtml(new Date(summary.lastSyncedAt).toLocaleString("pl-PL"))}</p>` : ""}
        <div class="button-row">
          <button class="secondary-action" data-anki-action="test">Sprawdź połączenie z Anki</button>
          <button class="secondary-action" data-anki-action="decks">Pobierz talie</button>
          <button class="secondary-action" data-anki-action="refresh" ${summary.total ? "" : "disabled"}>Odśwież istniejące słówka</button>
        </div>
        ${this.ankiState.decks.length ? `
          <label class="field-label">Talie
            <select id="ankiDeckSelect">
              <option value="">Wybierz talię lub wpisz zapytanie</option>
              ${this.ankiState.decks.map((deck) => `<option value="${escapeHtml(`deck:${deck}`)}">${escapeHtml(deck)}</option>`).join("")}
            </select>
          </label>` : ""}
        <label class="field-label">Zapytanie Anki
          <input id="ankiQuery" value="${escapeHtml(this.ankiState.query)}" placeholder="np. deck:Francuski">
        </label>
        <p class="field-hint">Przykłady: <code>deck:Francuski</code>, <code>tag:trudne</code>, <code>tag:FrenchHub</code>, <code>rated:7:1</code>, <code>leech</code>.</p>
        <button class="primary-action" data-anki-action="preview">Pobierz podgląd kart</button>
        ${cardsPreview ? `
          <h3>Podgląd kart (${this.ankiState.cardIds.length}, pokazano do 20)</h3>
          <ul class="anki-preview">${cardsPreview}</ul>
          <div class="anki-mapping">
            <label class="field-label">French field
              <select id="ankiFrenchField">${options("frenchField", this.ankiState.frenchField)}</select>
            </label>
            <label class="field-label">Polish field
              <select id="ankiPolishField">${options("polishField", this.ankiState.polishField)}</select>
            </label>
            <label class="field-label">Tags field (opcjonalnie)
              <select id="ankiTagsField">
                <option value="">Użyj natywnych tagów Anki</option>
                ${options("tagsField", this.ankiState.tagsField)}
              </select>
            </label>
          </div>
          <button class="primary-action" data-anki-action="import">Importuj do French Hub</button>
        ` : ""}
        <div class="feedback neutral" id="ankiOutput" ${this.ankiState.message ? "" : "hidden"}>${escapeHtml(this.ankiState.message)}</div>
        ${includeVocabularyList ? `
          <h3>Zapisane słówka</h3>
          <label class="field-label">Filtr
            <select id="ankiFilter">
              ${[["all", "wszystkie"], ["hard", "trudne"], ["sentence-ready", "zdania + słownictwo"], ["recognition-only", "tylko słownictwo"], ["needs-review", "do sprawdzenia"], ["invalid", "nieprawidłowe"], ["known", "znane"], ["recently-wrong", "ostatnio błędne"]].map(([value, label]) => `<option value="${value}" ${this.ankiState.filter === value ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </label>
          <p class="field-hint">Grupa czasownika: „regularny -er” może kwalifikować do bezpiecznych szablonów tylko przy certyfikowanych modułach; „nieregularny / nieznana grupa” pozostaje wyłącznie w słownictwie.</p>
          ${wordRows ? `<div class="table-scroll"><table class="anki-table"><thead><tr><th>Francuski</th><th>Polski</th><th>Typ</th><th>Rodzaj</th><th>Grupa czas.</th><th>L.mn.</th><th>Status</th><th>Akcje</th></tr></thead><tbody>${wordRows}</tbody></table></div>` : `<p class="muted">Brak lokalnie zapisanych słówek.</p>`}
          <div class="button-row">
            <button class="secondary-action" data-anki-action="practice-cache" ${summary.total ? "" : "disabled"}>Ćwicz zapisane słówka</button>
            <button class="secondary-action" data-anki-action="practice-intensive" ${selectIntensiveLeechWords(allWords).length ? "" : "disabled"}>Intensywna powtórka trudnych słów</button>
            <button class="secondary-action" data-anki-action="classify-ai" ${ambiguousCount && aiReady ? "" : "disabled"} title="${aiReady ? "" : "Włącz AI Coach w ustawieniach"}">Klasyfikuj niejasne słowa przez AI (${ambiguousCount})</button>
            ${ambiguousCount && !aiReady ? `<span class="muted">AI niedostępne — lokalna praktyka słownictwa nadal działa.</span>` : ""}
            ${this.ankiState.aiSuggestions.length ? `<button class="secondary-action" data-ai-suggestion-action="approve-safe">Zatwierdź bezpieczne propozycje zbiorczo</button>` : ""}
          </div>
          ${this.ankiState.aiClassificationMessage ? `<p class="feedback neutral">${escapeHtml(this.ankiState.aiClassificationMessage)}</p>` : ""}
          ${this.shouldShowDebug() && this.ankiState.aiRejectedSuggestions?.length ? `
            <details ${this.ankiState.aiClassificationDiagnosticsOpen ? "open" : ""} data-anki-classifier-diagnostics>
              <summary>Pominięte propozycje AI (${this.ankiState.aiRejectedSuggestions.length})</summary>
              <ul class="muted">
                ${this.ankiState.aiRejectedSuggestions.map((entry) => `
                  <li>
                    <strong>${escapeHtml(entry.id || "—")}</strong>
                    — ${escapeHtml(entry.errorCode || "unknown")}
                    ${entry.firstInvalidField ? ` · pole: ${escapeHtml(entry.firstInvalidField)}` : ""}
                    ${entry.receivedValue != null ? ` · wartość: ${escapeHtml(String(entry.receivedValue))}` : ""}
                    ${entry.validationIssueSummary ? ` · ${escapeHtml(entry.validationIssueSummary)}` : ""}
                  </li>
                `).join("")}
              </ul>
            </details>
          ` : ""}
          ${this.ankiState.aiSuggestions.length ? `
            <h3>Sugestie AI do sprawdzenia</h3>
            <p class="field-hint">Sugestie AI nie włączają automatycznie ćwiczeń zdaniowych. Lokalne reguły bezpieczeństwa mają pierwszeństwo.</p>
            <div class="table-scroll"><table class="anki-table"><thead><tr><th>Słowo</th><th>Propozycja</th><th>Pewność</th><th>Wyjaśnienie</th><th>Akcje</th></tr></thead><tbody>${aiSuggestionRows}</tbody></table></div>
          ` : ""}
        ` : ""}
      </article>
    `;
  }

  showAnkiMessage(message, connected = this.ankiState.connected) {
    this.ankiState.message = message;
    this.ankiState.connected = connected;
    if (this.appState.currentView === "anki") this.renderAnki();
    else this.renderSettings();
  }

  guessAnkiField(fields, candidates) {
    const lowered = fields.map((field) => field.toLowerCase());
    const index = lowered.findIndex((field) => candidates.includes(field));
    return index >= 0 ? fields[index] : fields[0] || "";
  }

  attachAnkiControlHandlers(origin) {
    this.view.querySelector("#ankiDeckSelect")?.addEventListener("change", (event) => {
      if (!event.target.value) return;
      this.ankiState.query = event.target.value;
      const query = this.view.querySelector("#ankiQuery");
      if (query) query.value = event.target.value;
    });
    this.view.querySelector("#ankiFilter")?.addEventListener("change", (event) => {
      this.ankiState.filter = event.target.value;
      this.renderAnki();
    });
    this.view.querySelectorAll("[data-anki-action]").forEach((button) => {
      button.addEventListener("click", async (event) => {
        const action = event.currentTarget.dataset.ankiAction;
        if (action === "practice-cache") {
          this.startCachedAnkiPractice(5, "mixed_review");
          return;
        }
        if (action === "practice-intensive") {
          this.startCachedAnkiPractice(0, "intensive_leeches");
          return;
        }
        const row = event.currentTarget.closest("[data-anki-word-id]");
        if (row) {
          const id = row.dataset.ankiWordId;
          if (action === "delete-word") deleteCachedAnkiWord(id);
          if (action === "mark-hard") updateCachedAnkiWord(id, { knownStatus: "hard", difficulty: "hard" });
          if (action === "mark-known") updateCachedAnkiWord(id, { knownStatus: "known" });
          if (action === "save-word") {
            const type = row.querySelector("[data-anki-edit='type']").value;
            const gender = row.querySelector("[data-anki-edit='gender']").value || null;
            const plural = row.querySelector("[data-anki-edit='plural']").value.trim() || null;
            const verbGroupRaw = row.querySelector("[data-anki-edit='verbGroup']")?.value || "";
            const verbGroup = type === "verb" ? (verbGroupRaw || null) : null;
            updateCachedAnkiWord(id, {
              type,
              gender,
              plural,
              verbGroup,
              metadataSource: "manual"
            });
          }
          this.showAnkiMessage(action === "delete-word" ? "Usunięto słówko wyłącznie z pamięci French Hub." : "Zapisano status słówka.");
          return;
        }
        button.disabled = true;
        try {
          if (action === "test") {
            const result = await testAnkiConnection();
            this.showAnkiMessage(result.ok ? "Połączenie z Anki działa." : result.messagePl, result.ok);
          }
          if (action === "decks") {
            this.ankiState.decks = await getAnkiDeckNames();
            this.showAnkiMessage(`Pobrano talie: ${this.ankiState.decks.length}.`, true);
          }
          if (action === "preview") {
            const query = this.view.querySelector("#ankiQuery")?.value.trim() || "";
            this.ankiState.query = query;
            this.ankiState.cardIds = await findAnkiCards(query);
            this.ankiState.previewCards = await getAnkiCardsInfo(this.ankiState.cardIds.slice(0, 20));
            this.ankiState.fields = extractFieldsFromCards(this.ankiState.previewCards);
            this.ankiState.frenchField = this.guessAnkiField(this.ankiState.fields, ["french", "français", "word", "front"]);
            this.ankiState.polishField = this.guessAnkiField(this.ankiState.fields, ["polish", "polski", "meaning", "back"]);
            this.ankiState.tagsField = "";
            this.showAnkiMessage(`Znaleziono karty: ${this.ankiState.cardIds.length}. Wybierz pola i importuj.`, true);
          }
          if (action === "import") {
            const frenchField = this.view.querySelector("#ankiFrenchField")?.value;
            const polishField = this.view.querySelector("#ankiPolishField")?.value;
            const tagsField = this.view.querySelector("#ankiTagsField")?.value || "";
            const allCards = await getAnkiCardsInfo(this.ankiState.cardIds);
            const items = importAnkiCardsToVocab(allCards, {
              frenchField,
              polishField,
              tagsField,
              querySource: this.ankiState.query
            }, { lexicon: this.database.lexicon || [] });
            this.showAnkiMessage(`Zaimportowano lub zaktualizowano słówka: ${items.length}.`, true);
          }
          if (action === "refresh") {
            const items = await refreshCachedAnkiVocabulary({ lexicon: this.database.lexicon || [] });
            this.showAnkiMessage(`Odświeżono lokalne słówka: ${items.length}.`, true);
          }
          if (action === "classify-ai") {
            if (!isAiCoachEnabled(this.settings)) {
              this.ankiState.aiClassificationMessage = "AI Coach jest wyłączony. Lokalna praktyka słownictwa nadal działa.";
              this.renderAnki();
              return;
            }
            const words = getCachedAnkiVocabulary();
            if (!getAmbiguousAnkiWords(words).length) {
              this.ankiState.aiClassificationMessage = "Brak niejasnych słów do klasyfikacji.";
              this.renderAnki();
              return;
            }
            this.ankiState.aiClassificationMessage = "Klasyfikowanie: paczka 0 z ?";
            this.ankiState.aiRejectedSuggestions = [];
            this.renderAnki();
            const existingSuggestions = [...(this.ankiState.aiSuggestions || [])];
            const showClassifierDebug = this.shouldShowDebug();
            const result = await classifyAnkiMetadataSequential(words, callAiCoach, this.settings, {
              onProgress: ({ batchIndex, totalBatches }) => {
                this.ankiState.aiClassificationMessage = `Klasyfikowanie: paczka ${batchIndex} z ${totalBatches}`;
                this.renderAnki();
              }
            });
            const mergedAccepted = [...existingSuggestions, ...(result.items || [])];
            const mergedRejected = [
              ...(this.ankiState.aiRejectedSuggestions || []),
              ...(result.rejectedSuggestions || [])
            ];
            this.ankiState.aiSuggestions = mergedAccepted;
            this.ankiState.aiRejectedSuggestions = mergedRejected;
            const acceptedCount = mergedAccepted.length;
            const rejectedCount = mergedRejected.length;
            if (!result.ok && isAnkiClassifierInfrastructureError(result.error)) {
              const summary = acceptedCount || rejectedCount
                ? formatAnkiClassifierSummaryMessage(acceptedCount, rejectedCount)
                : null;
              if (result.error === "ai_truncated_response") {
                this.ankiState.aiClassificationMessage = formatAnkiClassifierUserMessage(
                  summary
                    ? `${summary} Odpowiedź AI została ucięta w paczce ${result.stoppedAtBatch}/${result.totalBatches}. Spróbuj ponownie; aplikacja zmniejszy paczkę słów.`
                    : "Odpowiedź AI została ucięta. Spróbuj ponownie; aplikacja zmniejszy paczkę słów.",
                  result.error,
                  showClassifierDebug
                );
              } else {
                this.ankiState.aiClassificationMessage = formatAnkiClassifierUserMessage(
                  summary
                    ? `${summary} Nie udało się dokończyć klasyfikacji (paczka ${result.stoppedAtBatch}/${result.totalBatches}). Lokalna praktyka słownictwa nadal działa.`
                    : "Nie udało się odczytać odpowiedzi AI. Lokalna praktyka słownictwa nadal działa.",
                  result.error,
                  showClassifierDebug
                );
              }
              this.renderAnki();
              return;
            }
            this.ankiState.aiClassificationMessage = formatAnkiClassifierSummaryMessage(acceptedCount, rejectedCount);
            if (acceptedCount) {
              this.ankiState.aiClassificationMessage += ` (${result.totalBatches} paczek).`;
            }
            this.renderAnki();
          }
        } catch (error) {
          console.warn("[AnkiConnect UI] action failed", { action, code: error.code || "anki_unavailable" });
          if (action === "classify-ai") {
            this.ankiState.aiClassificationMessage = formatAnkiClassifierUserMessage(
              "Klasyfikacja AI jest chwilowo niedostępna. Lokalna praktyka słownictwa nadal działa.",
              "ai_connection_failed",
              this.shouldShowDebug()
            );
            this.renderAnki();
          } else {
            this.showAnkiMessage("Nie udało się połączyć z Anki. Upewnij się, że Anki jest otwarte i AnkiConnect działa.", false);
          }
        } finally {
          if (button.isConnected) button.disabled = false;
        }
      });
    });
    this.view.querySelectorAll("[data-ai-suggestion-action]").forEach((button) => {
      button.addEventListener("click", () => {
        const action = button.dataset.aiSuggestionAction;
        if (action === "approve-safe") {
          const remaining = [];
          for (const entry of this.ankiState.aiSuggestions || []) {
            if (isSafeAiMetadataSuggestion(entry.suggestion, entry.word)) {
              const confirmed = confirmedMetadataFromSuggestion(entry.suggestion, entry.word);
              updateCachedAnkiWord(entry.suggestion.id, {
                type: confirmed.type,
                gender: confirmed.gender,
                plural: confirmed.plural,
                verbGroup: confirmed.verbGroup,
                metadataSource: "manual",
                metadataConfidence: confirmed.metadataConfidence
              });
            } else {
              remaining.push(entry);
            }
          }
          this.ankiState.aiSuggestions = remaining;
          this.ankiState.aiClassificationMessage = "Zatwierdzono bezpieczne propozycje AI.";
          this.renderAnki();
          return;
        }
        const row = button.closest("[data-ai-suggestion-id]");
        if (!row) return;
        const suggestionId = row.dataset.aiSuggestionId;
        const entry = (this.ankiState.aiSuggestions || []).find((item) => item.suggestion.id === suggestionId);
        if (!entry) return;
        if (action === "approve") {
          const confirmed = confirmedMetadataFromSuggestion(entry.suggestion, entry.word);
          updateCachedAnkiWord(entry.suggestion.id, {
            type: confirmed.type,
            gender: confirmed.gender,
            plural: confirmed.plural,
            verbGroup: confirmed.verbGroup,
            metadataSource: "manual",
            metadataConfidence: confirmed.metadataConfidence
          });
          this.ankiState.aiSuggestions = this.ankiState.aiSuggestions.filter((item) => item.suggestion.id !== suggestionId);
          this.ankiState.aiClassificationMessage = "Zatwierdzono sugestię AI.";
        }
        if (action === "reject") {
          this.ankiState.aiSuggestions = this.ankiState.aiSuggestions.filter((item) => item.suggestion.id !== suggestionId);
          this.ankiState.aiClassificationMessage = "Odrzucono sugestię AI.";
        }
        this.renderAnki();
      });
    });
  }

  startCachedAnkiPractice(count, mode) {
    const words = getCachedAnkiVocabulary();
    const certifiedGrammar = Object.values(this.database.modules || {})
      .filter((module) => module.status === "active")
      .map((module) => module.id);
    const exercises = generateAnkiPracticeSet({
      words,
      count,
      mode,
      certifiedGrammar,
      seed: Date.now()
    });
    this.ankiState.practiceExercises = exercises;
    this.ankiState.practiceIndex = 0;
    this.ankiState.practiceValidation = null;
    this.ankiState.practiceHintShown = false;
    this.ankiState.practiceRevealShown = false;
    this.ankiState.practiceMessage = "";
    this.ankiState.practiceMode = mode;
    const leechCount = mode === "intensive_leeches" ? selectIntensiveLeechWords(words).length : 0;
    this.ankiState.message = exercises.length
      ? mode === "intensive_leeches"
        ? `Tryb intensywny: ${leechCount} trudnych słów, ${exercises.length} ćwiczeń (z lokalnej pamięci).`
        : "Ćwiczenia korzystają z lokalnie zapisanych słówek."
      : mode === "intensive_leeches"
        ? "Brak trudnych słów kwalifikujących się do intensywnej powtórki."
        : "Generator nie znalazł bezpiecznych ćwiczeń dla tych słówek. Uzupełnij metadane albo wybierz prostszy tryb.";
    if (exercises.length) {
      this.renderAnkiPracticeView();
    } else {
      this.renderAnki();
    }
  }

  renderAnkiPracticeMarkup() {
    const exercise = this.ankiState.practiceExercises[this.ankiState.practiceIndex];
    if (!exercise) return "";
    const feedback = this.ankiState.practiceValidation;
    const mode = exercise.ankiPracticeMode || "free_recall";
    const intensiveMeta = this.ankiState.practiceMode === "intensive_leeches"
      ? `<span>Pozostało trudnych słów: ${selectIntensiveLeechWords(getCachedAnkiVocabulary()).length}</span>`
      : "";
    const status = exercise.sourceWord?.knownStatus === "hard"
      ? "trudne"
      : exercise.sourceWord?.knownStatus === "known"
        ? "znane"
        : "w nauce";
    const reveal = mode === "learn" || this.ankiState.practiceRevealShown;
    const inputMarkup = mode === "multiple_choice"
      ? `<div class="options">${(exercise.options || []).map((option) => `
          <label class="option">
            <input type="radio" name="ankiAnswer" value="${escapeHtml(option)}" ${feedback ? "disabled" : ""}>
            <span>${escapeHtml(option)}</span>
          </label>
        `).join("")}</div>`
      : mode === "learn"
        ? ""
        : `
          <input class="answer-input" id="ankiPracticeAnswer" autocomplete="off" placeholder="Wpisz odpowiedź" ${feedback ? "disabled" : ""}>
          ${this.settings.showFrenchKeyboard ? this.renderFrenchKeyboard() : ""}
        `;
    return `
      <article class="panel anki-practice-panel">
        <p class="eyebrow">Ćwiczenie słówek z Anki</p>
        <div class="anki-practice-meta">
          <span>Karta ${this.ankiState.practiceIndex + 1} / ${this.ankiState.practiceExercises.length}</span>
          ${intensiveMeta}
          <span class="phase-pill">${escapeHtml(status)}</span>
        </div>
        <h2>${escapeHtml(exercise.promptPl)}</h2>
        ${mode === "learn" ? `<p class="anki-reveal-answer">${escapeHtml(exercise.sourceWord.fr)} → <strong>${escapeHtml(exercise.sourceWord.pl)}</strong></p>` : ""}
        ${reveal && mode !== "learn" ? `<p class="anki-reveal-answer">Znaczenie: <strong>${escapeHtml(exercise.expectedAnswer)}</strong></p>` : ""}
        ${reveal && exercise.exampleFr ? `<div class="example"><p class="fr">${escapeHtml(exercise.exampleFr)}</p>${exercise.examplePl ? `<p>${escapeHtml(exercise.examplePl)}</p>` : ""}</div>` : ""}
        ${exercise.preAttemptHintPl ? `<p class="mini-rule">${escapeHtml(exercise.preAttemptHintPl)}</p>` : ""}
        ${this.ankiState.practiceHintShown && exercise.hintPl ? `<p class="mini-rule">${escapeHtml(exercise.hintPl)}</p>` : ""}
        ${mode === "learn" ? `
          <div class="button-row">
            <button class="primary-action" data-anki-practice-action="remember" ${feedback ? "disabled" : ""}>Pamiętam</button>
            <button class="secondary-action" data-anki-practice-action="forget" ${feedback ? "disabled" : ""}>Nie pamiętam</button>
            <button class="secondary-action" data-anki-practice-action="continue">Ćwicz dalej</button>
          </div>
        ` : `
          <form id="ankiPracticeForm">
            ${inputMarkup}
            <div class="button-row">
              <button class="primary-action" type="submit" ${feedback ? "disabled" : ""}>Sprawdź</button>
              ${(mode === "assisted_recall" || mode === "free_recall" || mode === "reverse_recall") && !feedback ? `<button class="secondary-action" type="button" data-anki-practice-action="hint">Pokaż podpowiedź</button><button class="secondary-action" type="button" data-anki-practice-action="reveal">Pokaż znaczenie</button>` : ""}
            </div>
          </form>
        `}
        ${this.ankiState.practiceMessage ? `<p class="feedback neutral">${escapeHtml(this.ankiState.practiceMessage)}</p>` : ""}
        ${feedback ? `
          <div class="feedback ${escapeHtml(feedback.status)}">
            <strong>${feedback.status === "correct" ? "Dobrze" : feedback.status === "almost" ? "Prawie dobrze" : "Jeszcze nie"}</strong>
            <p>${escapeHtml(feedback.messagePl)}</p>
            ${feedback.correction ? `<p class="muted">Poprawna odpowiedź: ${escapeHtml(feedback.correction)}</p>` : ""}
            <button class="secondary-action" id="ankiNextPracticeBtn">Dalej</button>
          </div>
        ` : ""}
        <button class="secondary-action" id="endAnkiPracticeBtn">Zakończ sesję</button>
      </article>
    `;
  }

  renderAnkiPracticeView({ restoreScroll = null } = {}) {
    this.updateProfileBanner();
    this.appState.currentView = "anki-practice";
    this.saveAppState();
    this.view.innerHTML = `
      <section class="anki-practice-view">
        ${this.renderAnkiPracticeMarkup()}
      </section>
    `;
    this.attachAnkiPracticeHandlers();
    if (restoreScroll === null) {
      this.scrollToViewStart();
    } else {
      window.scrollTo({ top: restoreScroll, behavior: "auto" });
    }
  }

  attachAnkiPracticeHandlers() {
    const exercise = this.ankiState.practiceExercises[this.ankiState.practiceIndex];
    const preserveAndRender = () => {
      const currentScroll = window.scrollY;
      this.renderAnkiPracticeView({ restoreScroll: currentScroll });
    };
    this.view.querySelectorAll("[data-anki-practice-action]").forEach((button) => {
      button.addEventListener("click", () => {
        const action = button.dataset.ankiPracticeAction;
        if (!exercise) return;
        if (action === "hint") {
          this.ankiState.practiceHintShown = true;
          this.ankiState.practiceMessage = "";
          preserveAndRender();
        }
        if (action === "reveal") {
          this.ankiState.practiceRevealShown = true;
          this.ankiState.practiceMessage = "";
          preserveAndRender();
        }
        if (action === "remember" || action === "forget") {
          const remembered = action === "remember";
          const validation = {
            status: remembered ? "correct" : "wrong",
            messagePl: remembered ? "Zapisano: pamiętasz to słowo." : "Wrócimy do tego słowa w łatwiejszym kroku.",
            correction: null
          };
          recordAnkiPracticeAttempt(exercise, validation, remembered ? "Pamiętam" : "Nie pamiętam", {
            profileId: this.progressStore.getActiveProfileId()
          });
          if (this.ankiState.practiceMode === "intensive_leeches" && !remembered) {
            const wordId = exercise.sourceWordIds?.[0];
            const word = getCachedAnkiVocabulary().find((item) => item.id === wordId);
            if (word) {
              this.ankiState.practiceExercises = injectIntensiveLeechRetry(
                this.ankiState.practiceExercises,
                this.ankiState.practiceIndex,
                word,
                getCachedAnkiVocabulary(),
                Date.now()
              );
            }
          }
          this.ankiState.practiceValidation = validation;
          this.ankiState.practiceRevealShown = true;
          preserveAndRender();
        }
        if (action === "continue") {
          this.advanceAnkiPractice();
        }
      });
    });
    this.view.querySelector("#ankiPracticeForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!exercise || this.ankiState.practiceValidation) return;
      const answer = exercise.type === "multiple_choice"
        ? this.view.querySelector("input[name='ankiAnswer']:checked")?.value || ""
        : this.view.querySelector("#ankiPracticeAnswer")?.value || "";
      if (!answer.trim()) {
        this.ankiState.practiceMessage = exercise.type === "multiple_choice"
          ? "Wybierz jedną odpowiedź, zanim ją sprawdzisz."
          : "Najpierw spróbuj odpowiedzieć albo kliknij »Pokaż znaczenie«.";
        preserveAndRender();
        return;
      }
      const validation = validateFrenchResponse(exercise, answer, this.database, this.progressStore);
      recordAnkiPracticeAttempt(exercise, validation, answer, { profileId: this.progressStore.getActiveProfileId() });
      if (this.ankiState.practiceMode === "intensive_leeches" && validation.status === "wrong") {
        const wordId = exercise.sourceWordIds?.[0];
        const word = getCachedAnkiVocabulary().find((item) => item.id === wordId);
        if (word) {
          this.ankiState.practiceExercises = injectIntensiveLeechRetry(
            this.ankiState.practiceExercises,
            this.ankiState.practiceIndex,
            word,
            getCachedAnkiVocabulary(),
            Date.now()
          );
        }
      }
      this.ankiState.practiceValidation = validation;
      this.ankiState.practiceMessage = "";
      preserveAndRender();
    });
    this.view.querySelector("#ankiNextPracticeBtn")?.addEventListener("click", () => {
      this.advanceAnkiPractice();
    });
    this.view.querySelector("#endAnkiPracticeBtn")?.addEventListener("click", () => {
      this.ankiState.practiceExercises = [];
      this.ankiState.practiceValidation = null;
      this.ankiState.message = "Sesja słówek zakończona.";
      this.renderAnki();
    });
  }

  advanceAnkiPractice() {
    this.ankiState.practiceIndex += 1;
    this.ankiState.practiceValidation = null;
    this.ankiState.practiceHintShown = false;
    this.ankiState.practiceRevealShown = false;
    this.ankiState.practiceMessage = "";
    if (this.ankiState.practiceIndex >= this.ankiState.practiceExercises.length) {
      this.ankiState.practiceExercises = [];
      this.ankiState.message = "Powtórka zapisanych słówek zakończona.";
      this.renderAnki();
      return;
    }
    this.renderAnkiPracticeView();
  }
}
