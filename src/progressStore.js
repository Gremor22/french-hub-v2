import { PHASES, todayKey, clamp } from "./utils.js";

const STORAGE_KEY = "frenchHubV2.progress";
const DEFAULT_PROFILE_ID = "damian";
const PROFILE_LABELS = {
  damian: "Damian",
  sandbox: "Sandbox"
};

const DEFAULT_PROGRESS = {
  currentModuleId: "subject-pronouns",
  moduleProgress: {
    "subject-pronouns": {
      phase: "learn",
      currentPhase: "learn",
      lessonCompleted: false,
      completed: false,
      completedAt: null,
      completedPhases: {
        recognition: false,
        guided: false,
        production: false,
        checkpoint: false
      },
      masteryScore: 0,
      attempts: 0,
      correct: 0,
      almost: 0,
      wrong: 0,
      daysPracticed: [],
      completedExerciseIds: []
    }
  },
  currentSession: null,
  lastPhaseSummary: null,
  lastSessionSummary: null,
  attempts: [],
  weakRules: {}
};

const DEFAULT_PROFILE_SETTINGS = {
  damian: {
    unlockAllModules: false
  },
  sandbox: {
    unlockAllModules: false
  }
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function sessionProgressPhases() {
  return ["recognition", "guided", "production", "checkpoint"];
}

function ensureModule(progress, moduleId) {
  if (!progress.moduleProgress[moduleId]) {
    progress.moduleProgress[moduleId] = {
      phase: "learn",
      currentPhase: "learn",
      lessonCompleted: false,
      completed: false,
      completedAt: null,
      completedPhases: {
        recognition: false,
        guided: false,
        production: false,
        checkpoint: false
      },
      masteryScore: 0,
      attempts: 0,
      correct: 0,
      almost: 0,
      wrong: 0,
      daysPracticed: [],
      completedExerciseIds: []
    };
  }
  const moduleProgress = progress.moduleProgress[moduleId];
  moduleProgress.lessonCompleted = moduleProgress.lessonCompleted === true;
  moduleProgress.completed = moduleProgress.completed === true;
  moduleProgress.completedAt = moduleProgress.completedAt || null;
  moduleProgress.completedPhases = {
    recognition: false,
    guided: false,
    production: false,
    checkpoint: false,
    ...(moduleProgress.completedPhases || {})
  };
  if (!PHASES.includes(moduleProgress.phase)) {
    moduleProgress.phase = "learn";
  }
  moduleProgress.currentPhase = PHASES.includes(moduleProgress.currentPhase)
    ? moduleProgress.currentPhase
    : moduleProgress.phase;
  if (moduleId === "subject-pronouns" && moduleProgress.phase === "checkpoint" && moduleProgress.lessonCompleted !== true) {
    moduleProgress.phase = "learn";
    moduleProgress.currentPhase = "learn";
    progress.currentSession = null;
  }
  return progress.moduleProgress[moduleId];
}

export class ProgressStore {
  constructor(storage = window.localStorage) {
    this.storage = storage;
    this.root = this.loadRoot();
    this.state = this.getActiveProfileState();
    this.save();
  }

  loadProfileState(rawState = {}) {
    const parsed = rawState || {};
    const merged = { ...clone(DEFAULT_PROGRESS), ...parsed };
    merged.moduleProgress = { ...clone(DEFAULT_PROGRESS).moduleProgress, ...(parsed.moduleProgress || {}) };
    merged.currentSession = parsed.currentSession ?? null;
    merged.lastPhaseSummary = parsed.lastPhaseSummary ?? null;
    merged.lastSessionSummary = parsed.lastSessionSummary ?? null;
    merged.attempts = Array.isArray(parsed.attempts) ? parsed.attempts : [];
    merged.weakRules = parsed.weakRules || {};
    ensureModule(merged, merged.currentModuleId || "subject-pronouns");
    this.migrateSubjectPronounsState(merged);
    return merged;
  }

  loadRoot() {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return this.createDefaultRoot();
      const parsed = JSON.parse(raw);
      if (parsed.profiles) {
        return this.normalizeRoot(parsed);
      }
      return this.migrateLegacyProgressToProfiles(parsed);
    } catch {
      return this.createDefaultRoot();
    }
  }

  createDefaultRoot() {
    return this.normalizeRoot({
      activeProfileId: DEFAULT_PROFILE_ID,
      profileSettings: clone(DEFAULT_PROFILE_SETTINGS),
      profiles: {
        damian: clone(DEFAULT_PROGRESS),
        sandbox: clone(DEFAULT_PROGRESS)
      }
    });
  }

  migrateLegacyProgressToProfiles(legacyProgress) {
    return this.normalizeRoot({
      activeProfileId: DEFAULT_PROFILE_ID,
      profileSettings: clone(DEFAULT_PROFILE_SETTINGS),
      profiles: {
        damian: this.loadProfileState(legacyProgress),
        sandbox: clone(DEFAULT_PROGRESS)
      }
    });
  }

  normalizeRoot(root) {
    const activeProfileId = root.activeProfileId && PROFILE_LABELS[root.activeProfileId]
      ? root.activeProfileId
      : DEFAULT_PROFILE_ID;
    const profiles = {
      damian: this.loadProfileState(root.profiles?.damian || clone(DEFAULT_PROGRESS)),
      sandbox: this.loadProfileState(root.profiles?.sandbox || clone(DEFAULT_PROGRESS))
    };
    return {
      activeProfileId,
      profileSettings: {
        ...clone(DEFAULT_PROFILE_SETTINGS),
        ...(root.profileSettings || {}),
        damian: {
          ...DEFAULT_PROFILE_SETTINGS.damian,
          ...(root.profileSettings?.damian || {})
        },
        sandbox: {
          ...DEFAULT_PROFILE_SETTINGS.sandbox,
          ...(root.profileSettings?.sandbox || {})
        }
      },
      profiles
    };
  }

  getActiveProfileState() {
    return this.root.profiles[this.root.activeProfileId] || this.root.profiles[DEFAULT_PROFILE_ID];
  }

  save() {
    this.root.profiles[this.root.activeProfileId] = this.state;
    this.storage.setItem(STORAGE_KEY, JSON.stringify(this.root));
  }

  getState() {
    return this.state;
  }

  getRootState() {
    return this.root;
  }

  getProfiles() {
    return Object.entries(PROFILE_LABELS).map(([id, label]) => ({ id, label }));
  }

  getActiveProfileId() {
    return this.root.activeProfileId;
  }

  getActiveProfileLabel() {
    return PROFILE_LABELS[this.getActiveProfileId()] || PROFILE_LABELS[DEFAULT_PROFILE_ID];
  }

  isSandboxProfile() {
    return this.getActiveProfileId() === "sandbox";
  }

  isDamianProfile() {
    return this.getActiveProfileId() === "damian";
  }

  canResetFreely() {
    return this.isSandboxProfile();
  }

  canShowDebugTools() {
    return this.isSandboxProfile();
  }

  setActiveProfile(profileId) {
    if (!PROFILE_LABELS[profileId]) return;
    this.root.profiles[this.root.activeProfileId] = this.state;
    this.root.activeProfileId = profileId;
    this.state = this.getActiveProfileState();
    this.save();
  }

  isSandboxUnlockAllEnabled() {
    return this.root.profileSettings.sandbox.unlockAllModules === true;
  }

  setSandboxUnlockAll(enabled) {
    this.root.profileSettings.sandbox.unlockAllModules = Boolean(enabled);
    this.save();
  }

  getCurrentModuleId() {
    return this.state.currentModuleId;
  }

  setCurrentModule(moduleId) {
    this.state.currentModuleId = moduleId;
    ensureModule(this.state, moduleId);
    this.state.currentSession = null;
    this.save();
  }

  getModuleProgress(moduleId = this.getCurrentModuleId()) {
    return ensureModule(this.state, moduleId);
  }

  migrateSubjectPronounsState(state = this.state) {
    const moduleProgress = ensureModule(state, "subject-pronouns");
    if (moduleProgress.phase === "checkpoint" && moduleProgress.lessonCompleted !== true) {
      moduleProgress.phase = "learn";
      moduleProgress.currentPhase = "learn";
      state.currentSession = null;
    }
    if (moduleProgress.lessonCompleted !== true) {
      moduleProgress.phase = "learn";
      moduleProgress.currentPhase = "learn";
    }
    return state;
  }

  getFirstIncompletePhase(moduleId = this.getCurrentModuleId()) {
    const moduleProgress = ensureModule(this.state, moduleId);
    if (moduleProgress.lessonCompleted !== true) return "learn";
    if (!moduleProgress.completedPhases.recognition) return "recognition";
    if (!moduleProgress.completedPhases.guided) return "guided";
    if (!moduleProgress.completedPhases.production) return "production";
    if (!moduleProgress.completedPhases.checkpoint) return "checkpoint";
    return "summary";
  }

  isModuleCompleted(moduleId) {
    const moduleProgress = ensureModule(this.state, moduleId);
    if (moduleProgress.completed === true) return true;
    const allPhasesCompleted = sessionProgressPhases().every((phase) => moduleProgress.completedPhases[phase] === true);
    if (allPhasesCompleted && moduleProgress.masteryScore >= 0.8) {
      moduleProgress.completed = true;
      moduleProgress.completedAt = new Date().toISOString();
      this.save();
      return true;
    }
    return false;
  }

  isModuleUnlocked(module, modulesById = {}) {
    if (this.isSandboxProfile()) return true;
    if (module.status === "planned") return false;
    return (module.prerequisites || []).every((moduleId) => {
      if (!modulesById[moduleId]) return false;
      return this.isModuleCompleted(moduleId);
    });
  }

  syncPhaseToFirstIncomplete(moduleId = this.getCurrentModuleId()) {
    const moduleProgress = ensureModule(this.state, moduleId);
    const nextPhase = this.getFirstIncompletePhase(moduleId);
    if (moduleProgress.phase !== nextPhase) {
      moduleProgress.phase = nextPhase;
      moduleProgress.currentPhase = nextPhase;
      if (this.state.currentSession && this.state.currentSession.phase !== nextPhase) {
        this.state.currentSession = null;
      }
      this.save();
    }
    return nextPhase;
  }

  markLessonCompleted(moduleId = this.getCurrentModuleId()) {
    const moduleProgress = ensureModule(this.state, moduleId);
    moduleProgress.lessonCompleted = true;
    moduleProgress.phase = "recognition";
    moduleProgress.currentPhase = "recognition";
    this.save();
  }

  getCurrentSession() {
    return this.state.currentSession;
  }

  createSession(moduleId, phase) {
    const now = new Date().toISOString();
    this.state.currentSession = {
      id: `${moduleId}-${phase}-${Date.now()}`,
      moduleId,
      phase,
      profileId: this.getActiveProfileId(),
      sandboxPreview: this.isSandboxProfile(),
      bypassPrerequisites: this.isSandboxProfile(),
      startedAt: now,
      completedExerciseIds: [],
      shuffledOptionsByExerciseId: {},
      exerciseHistory: [],
      exerciseStartedAtById: {},
      currentExerciseId: null,
      correctCount: 0,
      almostCount: 0,
      wrongCount: 0,
      errorTags: {},
      warningTags: {},
      isCompleted: false
    };
    this.save();
    return this.state.currentSession;
  }

  ensureSession(moduleId, phase) {
    const session = this.state.currentSession;
    if (
      !session ||
      session.moduleId !== moduleId ||
      session.phase !== phase ||
      session.isCompleted
    ) {
      return this.createSession(moduleId, phase);
    }
    return session;
  }

  setCurrentExercise(exerciseId) {
    if (!this.state.currentSession) return;
    this.state.currentSession.currentExerciseId = exerciseId;
    if (exerciseId) {
      this.state.currentSession.exerciseStartedAtById = this.state.currentSession.exerciseStartedAtById || {};
      if (!this.state.currentSession.exerciseStartedAtById[exerciseId]) {
        this.state.currentSession.exerciseStartedAtById[exerciseId] = Date.now();
      }
    }
    this.save();
  }

  completeCurrentExercise(exerciseId, validationResult) {
    const session = this.state.currentSession;
    if (!session || session.isCompleted) return null;

    session.completedExerciseIds = Array.from(new Set([
      ...(session.completedExerciseIds || []),
      exerciseId
    ]));
    session.exerciseHistory = [...(session.exerciseHistory || []), exerciseId];
    session.currentExerciseId = null;

    if (validationResult.status === "correct") session.correctCount += 1;
    if (validationResult.status === "almost") session.almostCount += 1;
    if (validationResult.status === "wrong") session.wrongCount += 1;

    for (const tag of validationResult.errorTags || []) {
      session.errorTags[tag] = (session.errorTags[tag] || 0) + 1;
    }
    for (const tag of validationResult.warningTags || []) {
      session.warningTags[tag] = (session.warningTags[tag] || 0) + 1;
    }

    this.save();
    return session;
  }

  completePhase(moduleId, phase) {
    const session = this.ensureSession(moduleId, phase);
    session.isCompleted = true;
    session.currentExerciseId = null;
    const total = session.correctCount + session.almostCount + session.wrongCount;
    const wrongEtreConjugations = session.errorTags?.wrong_etre_form || 0;
    const seriousSentenceOrderErrors = session.errorTags?.sentence_order || 0;
    const seriousErEndingErrors = session.errorTags?.er_wrong_ending || 0;
    const seriousNegationOrderErrors = session.errorTags?.negation_wrong_order || 0;
    const missingNegationParts = (session.errorTags?.missing_ne || 0) + (session.errorTags?.missing_pas || 0);
    const seriousQuestionOrderErrors = session.errorTags?.question_wrong_order || 0;
    const questionEstCeQueErrors = (session.errorTags?.question_missing_est_ce_que || 0) + (session.errorTags?.question_wrong_elision || 0);
    const seriousArticleGenderErrors = session.errorTags?.article_wrong_gender || 0;
    const seriousArticleNumberErrors = session.errorTags?.article_wrong_number || 0;
    const seriousDefiniteArticleGenderErrors = session.errorTags?.definite_article_wrong_gender || 0;
    const seriousDefiniteArticleNumberErrors = session.errorTags?.definite_article_wrong_number || 0;
    const seriousDefiniteArticleElisionErrors = session.errorTags?.definite_article_elision_missing || 0;
    const seriousPartitiveGenderErrors = session.errorTags?.partitive_wrong_gender || 0;
    const seriousPartitiveNumberErrors = session.errorTags?.partitive_wrong_number || 0;
    const seriousPartitiveElisionErrors = session.errorTags?.partitive_elision_missing || 0;
    const seriousPartitiveDefiniteConfusions = session.errorTags?.partitive_definite_instead_of_partitive || 0;
    const seriousContractedMissingErrors = (session.errorTags?.contracted_a_le_required || 0) +
      (session.errorTags?.contracted_a_les_required || 0) +
      (session.errorTags?.contracted_de_le_required || 0) +
      (session.errorTags?.contracted_de_les_required || 0);
    const seriousContractedGenderNumberErrors = (session.errorTags?.contracted_wrong_gender || 0) +
      (session.errorTags?.contracted_wrong_number || 0);
    const seriousContractedNoContractionErrors = (session.errorTags?.contracted_no_contraction_with_la || 0) +
      (session.errorTags?.contracted_no_contraction_with_l || 0);
    const seriousPluralMissingSErrors = session.errorTags?.plural_missing_s || 0;
    const seriousPluralWrongArticleErrors = session.errorTags?.plural_wrong_article || 0;
    const seriousPluralArticleNumberErrors = session.errorTags?.plural_article_number_mismatch || 0;
    const seriousAdjectiveMissingEErrors = session.errorTags?.adjective_feminine_missing_e || 0;
    const seriousAdjectiveWrongGenderErrors = session.errorTags?.adjective_wrong_gender || 0;
    const seriousAdjectivePositionOrderErrors = session.errorTags?.adjective_position_wrong_order || 0;
    const seriousAdjectivePositionAgreementErrors = session.errorTags?.adjective_position_wrong_agreement || 0;
    const seriousPossessiveGenderErrors = session.errorTags?.possessive_wrong_gender || 0;
    const seriousPossessiveNumberErrors = session.errorTags?.possessive_wrong_number || 0;
    const seriousPossessiveVowelErrors = session.errorTags?.possessive_vowel_exception || 0;
    const seriousDemonstrativeGenderErrors = session.errorTags?.demonstrative_wrong_gender || 0;
    const seriousDemonstrativeNumberErrors = session.errorTags?.demonstrative_wrong_number || 0;
    const seriousDemonstrativeVowelErrors = session.errorTags?.demonstrative_vowel_exception || 0;
    const seriousPlaceChoiceErrors = session.errorTags?.place_preposition_wrong_choice || 0;
    const seriousPlaceMissingDeErrors = session.errorTags?.place_expression_missing_de || 0;
    const seriousPlaceMissingEtreErrors = session.errorTags?.place_sentence_missing_etre || 0;
    const seriousCountryCityChoiceErrors = session.errorTags?.country_city_preposition_wrong_choice || 0;
    const seriousCityRequiredErrors = session.errorTags?.city_preposition_a_required || 0;
    const seriousFeminineCountryErrors = session.errorTags?.feminine_country_en_required || 0;
    const seriousMasculineCountryErrors = session.errorTags?.masculine_country_au_required || 0;
    const seriousPluralCountryErrors = session.errorTags?.plural_country_aux_required || 0;
    const seriousAllerFormErrors = session.errorTags?.aller_wrong_form || 0;
    const seriousAllerMissingPlaceErrors = session.errorTags?.aller_missing_place_preposition || 0;
    const seriousAllerContractionErrors = session.errorTags?.aller_wrong_place_contraction || 0;
    const seriousFaireFormErrors = session.errorTags?.faire_wrong_form || 0;
    const seriousFaireMissingArticleErrors = session.errorTags?.faire_missing_article || 0;
    const seriousFaireArticleGenderErrors = session.errorTags?.faire_wrong_article_gender || 0;
    const seriousModalFormErrors = session.errorTags?.modal_wrong_form || 0;
    const seriousModalInfinitiveErrors = session.errorTags?.modal_infinitive_required || 0;
    const seriousModalSubjectMismatchErrors = session.errorTags?.modal_subject_form_mismatch || 0;
    const seriousReflexivePronounErrors = session.errorTags?.reflexive_pronoun_wrong || 0;
    const seriousReflexiveElisionErrors = session.errorTags?.reflexive_elision_missing || 0;
    const seriousReflexiveVerbFormErrors = session.errorTags?.reflexive_wrong_verb_form || 0;
    const seriousProgressiveEtreErrors = session.errorTags?.present_progressive_wrong_etre || 0;
    const seriousProgressiveMissingDeErrors = session.errorTags?.present_progressive_missing_de || 0;
    const seriousProgressiveInfinitiveErrors = session.errorTags?.present_progressive_infinitive_required || 0;
    const seriousProgressiveElisionErrors = session.errorTags?.present_progressive_de_elision_required || 0;
    const seriousFutureAllerErrors = session.errorTags?.futur_proche_wrong_aller || 0;
    const seriousFutureInfinitiveErrors = session.errorTags?.futur_proche_infinitive_required || 0;
    const seriousFutureSubjectMismatchErrors = session.errorTags?.futur_proche_aller_subject_mismatch || 0;
    const seriousRecentVenirErrors = session.errorTags?.passe_recent_wrong_venir || 0;
    const seriousRecentMissingDeErrors = session.errorTags?.passe_recent_missing_de || 0;
    const seriousRecentInfinitiveErrors = session.errorTags?.passe_recent_infinitive_required || 0;
    const seriousRecentElisionErrors = session.errorTags?.passe_recent_de_elision_required || 0;
    const seriousImperativeFormErrors = session.errorTags?.imperative_wrong_form || 0;
    const seriousImperativePronounErrors = session.errorTags?.imperative_subject_pronoun_used || 0;
    const seriousImperativeDropSErrors = session.errorTags?.imperative_er_tu_s_not_dropped || 0;
    const seriousImperativeIrregularErrors = session.errorTags?.imperative_irregular_wrong_form || 0;
    const seriousPasseComposeAvoirErrors = session.errorTags?.passe_compose_wrong_avoir || 0;
    const seriousPasseComposeParticipleErrors = session.errorTags?.passe_compose_participle_required || 0;
    const seriousPasseComposeErParticipleErrors = session.errorTags?.passe_compose_regular_er_participle_error || 0;
    const seriousPasseComposeEtreErrors = session.errorTags?.passe_compose_wrong_auxiliary_etre || 0;
    const seriousImparfaitEndingErrors = session.errorTags?.imparfait_wrong_ending || 0;
    const seriousImparfaitSubjectEndingErrors = session.errorTags?.imparfait_subject_ending_mismatch || 0;
    const seriousImparfaitPresentErrors = session.errorTags?.imparfait_present_used || 0;
    const seriousImparfaitEtreErrors = session.errorTags?.imparfait_etre_irregular_error || 0;
    const checkpointRate = total ? (session.correctCount + session.almostCount) / total : 0;
    this.state.lastPhaseSummary = {
      sessionId: session.id,
      moduleId,
      phase,
      completedAt: new Date().toISOString(),
      correctCount: session.correctCount,
      almostCount: session.almostCount,
      wrongCount: session.wrongCount,
      total,
      phasePassed: phase !== "checkpoint" || (
        checkpointRate >= 0.8 &&
        wrongEtreConjugations <= 2 &&
        seriousSentenceOrderErrors <= 2 &&
        seriousErEndingErrors <= 2 &&
        seriousNegationOrderErrors <= 2 &&
        missingNegationParts <= 2 &&
        seriousQuestionOrderErrors <= 2 &&
        questionEstCeQueErrors <= 2 &&
        seriousArticleGenderErrors <= 2 &&
        seriousArticleNumberErrors <= 2 &&
        seriousDefiniteArticleGenderErrors <= 2 &&
        seriousDefiniteArticleNumberErrors <= 2 &&
        seriousDefiniteArticleElisionErrors <= 2 &&
        seriousPartitiveGenderErrors <= 2 &&
        seriousPartitiveNumberErrors <= 2 &&
        seriousPartitiveElisionErrors <= 2 &&
        seriousPartitiveDefiniteConfusions <= 2 &&
        seriousContractedMissingErrors <= 2 &&
        seriousContractedGenderNumberErrors <= 2 &&
        seriousContractedNoContractionErrors <= 2 &&
        seriousPluralMissingSErrors <= 2 &&
        seriousPluralWrongArticleErrors <= 2 &&
        seriousPluralArticleNumberErrors <= 2 &&
        seriousAdjectiveMissingEErrors <= 2 &&
        seriousAdjectiveWrongGenderErrors <= 2 &&
        seriousAdjectivePositionOrderErrors <= 2 &&
        seriousAdjectivePositionAgreementErrors <= 2 &&
        seriousPossessiveGenderErrors <= 2 &&
        seriousPossessiveNumberErrors <= 2 &&
        seriousPossessiveVowelErrors <= 2 &&
        seriousDemonstrativeGenderErrors <= 2 &&
        seriousDemonstrativeNumberErrors <= 2 &&
        seriousDemonstrativeVowelErrors <= 2 &&
        seriousPlaceChoiceErrors <= 2 &&
        seriousPlaceMissingDeErrors <= 2 &&
        seriousPlaceMissingEtreErrors <= 2 &&
        seriousCountryCityChoiceErrors <= 2 &&
        seriousCityRequiredErrors <= 2 &&
        seriousFeminineCountryErrors <= 2 &&
        seriousMasculineCountryErrors <= 2 &&
        seriousPluralCountryErrors <= 2 &&
        seriousAllerFormErrors <= 2 &&
        seriousAllerMissingPlaceErrors <= 2 &&
        seriousAllerContractionErrors <= 2 &&
        seriousFaireFormErrors <= 2 &&
        seriousFaireMissingArticleErrors <= 2 &&
        seriousFaireArticleGenderErrors <= 2 &&
        seriousModalFormErrors <= 2 &&
        seriousModalInfinitiveErrors <= 2 &&
        seriousModalSubjectMismatchErrors <= 2 &&
        seriousReflexivePronounErrors <= 2 &&
        seriousReflexiveElisionErrors <= 2 &&
        seriousReflexiveVerbFormErrors <= 2 &&
        seriousProgressiveEtreErrors <= 2 &&
        seriousProgressiveMissingDeErrors <= 2 &&
        seriousProgressiveInfinitiveErrors <= 2 &&
        seriousProgressiveElisionErrors <= 2 &&
        seriousFutureAllerErrors <= 2 &&
        seriousFutureInfinitiveErrors <= 2 &&
        seriousFutureSubjectMismatchErrors <= 2 &&
        seriousRecentVenirErrors <= 2 &&
        seriousRecentMissingDeErrors <= 2 &&
        seriousRecentInfinitiveErrors <= 2 &&
        seriousRecentElisionErrors <= 2 &&
        seriousImperativeFormErrors <= 2 &&
        seriousImperativePronounErrors <= 2 &&
        seriousImperativeDropSErrors <= 2 &&
        seriousImperativeIrregularErrors <= 2 &&
        seriousPasseComposeAvoirErrors <= 2 &&
        seriousPasseComposeParticipleErrors <= 2 &&
        seriousPasseComposeErParticipleErrors <= 2 &&
        seriousPasseComposeEtreErrors <= 2 &&
        seriousImparfaitEndingErrors <= 2 &&
        seriousImparfaitSubjectEndingErrors <= 2 &&
        seriousImparfaitPresentErrors <= 2 &&
        seriousImparfaitEtreErrors <= 2
      ),
      checkpointRate,
      seriousSentenceOrderErrors,
      seriousErEndingErrors,
      seriousNegationOrderErrors,
      missingNegationParts,
      seriousQuestionOrderErrors,
      questionEstCeQueErrors,
      seriousArticleGenderErrors,
      seriousArticleNumberErrors,
      seriousDefiniteArticleGenderErrors,
      seriousDefiniteArticleNumberErrors,
      seriousDefiniteArticleElisionErrors,
      seriousPartitiveGenderErrors,
      seriousPartitiveNumberErrors,
      seriousPartitiveElisionErrors,
      seriousPartitiveDefiniteConfusions,
      seriousContractedMissingErrors,
      seriousContractedGenderNumberErrors,
      seriousContractedNoContractionErrors,
      seriousPluralMissingSErrors,
      seriousPluralWrongArticleErrors,
      seriousPluralArticleNumberErrors,
      seriousAdjectiveMissingEErrors,
      seriousAdjectiveWrongGenderErrors,
      seriousAdjectivePositionOrderErrors,
      seriousAdjectivePositionAgreementErrors,
      seriousPossessiveGenderErrors,
      seriousPossessiveNumberErrors,
      seriousPossessiveVowelErrors,
      seriousDemonstrativeGenderErrors,
      seriousDemonstrativeNumberErrors,
      seriousDemonstrativeVowelErrors,
      seriousPlaceChoiceErrors,
      seriousPlaceMissingDeErrors,
      seriousPlaceMissingEtreErrors,
      seriousCountryCityChoiceErrors,
      seriousCityRequiredErrors,
      seriousFeminineCountryErrors,
      seriousMasculineCountryErrors,
      seriousPluralCountryErrors,
      seriousAllerFormErrors,
      seriousAllerMissingPlaceErrors,
      seriousAllerContractionErrors,
      seriousFaireFormErrors,
      seriousFaireMissingArticleErrors,
      seriousFaireArticleGenderErrors,
      seriousModalFormErrors,
      seriousModalInfinitiveErrors,
      seriousModalSubjectMismatchErrors,
      seriousReflexivePronounErrors,
      seriousReflexiveElisionErrors,
      seriousReflexiveVerbFormErrors,
      seriousProgressiveEtreErrors,
      seriousProgressiveMissingDeErrors,
      seriousProgressiveInfinitiveErrors,
      seriousProgressiveElisionErrors,
      seriousFutureAllerErrors,
      seriousFutureInfinitiveErrors,
      seriousFutureSubjectMismatchErrors,
      seriousRecentVenirErrors,
      seriousRecentMissingDeErrors,
      seriousRecentInfinitiveErrors,
      seriousRecentElisionErrors,
      seriousImperativeFormErrors,
      seriousImperativePronounErrors,
      seriousImperativeDropSErrors,
      seriousImperativeIrregularErrors,
      seriousPasseComposeAvoirErrors,
      seriousPasseComposeParticipleErrors,
      seriousPasseComposeErParticipleErrors,
      seriousPasseComposeEtreErrors,
      seriousImparfaitEndingErrors,
      seriousImparfaitSubjectEndingErrors,
      seriousImparfaitPresentErrors,
      seriousImparfaitEtreErrors,
      errorTags: { ...(session.errorTags || {}) },
      warningTags: { ...(session.warningTags || {}) },
      completedExerciseIds: [...(session.completedExerciseIds || [])]
    };
    if (sessionProgressPhases().includes(phase)) {
      ensureModule(this.state, moduleId).completedPhases[phase] = true;
    }
    this.save();
    return this.state.lastPhaseSummary;
  }

  getLastPhaseSummary() {
    return this.state.lastPhaseSummary;
  }

  completeDailySession(moduleId, moduleTitle) {
    const moduleProgress = ensureModule(this.state, moduleId);
    const mastery = this.analyzeModuleMastery(moduleId);
    const decision = this.getSummaryDecision(moduleId);
    const attempts = this.state.attempts.filter((attempt) => attempt.moduleId === moduleId);
    const weakTags = attempts.reduce((tags, attempt) => {
      for (const tag of attempt.errorTags || []) {
        tags[tag] = (tags[tag] || 0) + 1;
      }
      return tags;
    }, {});

    this.state.lastSessionSummary = {
      moduleId,
      moduleTitle,
      completedAt: new Date().toISOString(),
      practiced: moduleTitle,
      masteryScore: moduleProgress.masteryScore,
      masteryPercent: mastery.masteryPercent,
      attempts: moduleProgress.attempts,
      correct: moduleProgress.correct,
      almost: moduleProgress.almost,
      wrong: moduleProgress.wrong,
      weakTags,
      weakErrorTags: mastery.weakErrorTags,
      masteredErrorTags: mastery.masteredErrorTags,
      needsReview: mastery.needsReview,
      recommendedNextDifficulty: mastery.recommendedNextDifficulty,
      suggestedNextAction: decision.action,
      suggestedNextActionPl: decision.labelPl,
      decisionReasonPl: decision.reasonPl,
      revisitHintPl: "Wróć do tematu jutro albo pojutrze, żeby utrwalić reguły bez przeciążania pamięci."
    };
    if (!this.isSandboxProfile() && moduleProgress.masteryScore >= 0.8) {
      moduleProgress.completed = true;
      moduleProgress.completedAt = new Date().toISOString();
    }
    this.save();
    return this.state.lastSessionSummary;
  }

  getLastSessionSummary() {
    return this.state.lastSessionSummary;
  }

  setPhase(moduleId, phase) {
    if (!PHASES.includes(phase)) return;
    const moduleProgress = ensureModule(this.state, moduleId);
    moduleProgress.phase = phase;
    moduleProgress.currentPhase = phase;
    this.save();
  }

  resetModule(moduleId) {
    this.state.moduleProgress[moduleId] = clone(DEFAULT_PROGRESS.moduleProgress[moduleId] || {
      phase: "learn",
      currentPhase: "learn",
      lessonCompleted: false,
      completed: false,
      completedAt: null,
      completedPhases: {
        recognition: false,
        guided: false,
        production: false,
        checkpoint: false
      },
      masteryScore: 0,
      attempts: 0,
      correct: 0,
      almost: 0,
      wrong: 0,
      daysPracticed: [],
      completedExerciseIds: []
    });
    this.state.currentSession = null;
    this.state.lastPhaseSummary = null;
    this.state.lastSessionSummary = null;
    this.state.attempts = this.state.attempts.filter((attempt) => attempt.moduleId !== moduleId);
    this.state.weakRules = {};
    if (this.state.currentModuleId === moduleId) {
      this.state.moduleProgress[moduleId].phase = "learn";
      this.state.moduleProgress[moduleId].currentPhase = "learn";
    }
    this.save();
  }

  advancePhase(moduleId) {
    const moduleProgress = ensureModule(this.state, moduleId);
    const currentIndex = PHASES.indexOf(moduleProgress.phase);
    const nextPhase = PHASES[clamp(currentIndex + 1, 0, PHASES.length - 1)];
    moduleProgress.phase = nextPhase;
    this.save();
    return nextPhase;
  }

  recordAttempt(exercise, validationResult, userAnswer, metadata = {}) {
    const moduleProgress = ensureModule(this.state, exercise.moduleId);
    const startedAt = this.state.currentSession?.exerciseStartedAtById?.[exercise.id] || null;
    const attempt = {
      id: `${exercise.id}-${Date.now()}`,
      timestamp: new Date().toISOString(),
      exerciseId: exercise.id,
      moduleId: exercise.moduleId,
      phase: exercise.phase,
      promptPl: exercise.promptPl || null,
      exerciseType: exercise.type,
      targetGrammar: exercise.targetGrammar || [],
      grammarFocus: exercise.grammarFocus || exercise.targetGrammar?.[0] || null,
      difficulty: exercise.difficulty ?? null,
      status: validationResult.status,
      resultStatus: validationResult.status,
      score: validationResult.score,
      userAnswer,
      normalizedAnswer: validationResult.debug?.normalizedAnswer || null,
      expectedAnswer: exercise.expectedAnswer,
      correctAnswer: exercise.correctAnswer || exercise.expectedAnswer || null,
      correction: validationResult.correction,
      errorTags: validationResult.errorTags,
      errorTag: validationResult.errorTags?.[0] || null,
      warningTags: validationResult.warningTags,
      structuredDiagnosis: validationResult.structuredDiagnosis || null,
      responseTimeMs: startedAt ? Date.now() - startedAt : null,
      usedHint: metadata.usedHint || false,
      usedLexicalHelp: metadata.usedLexicalHelp || false,
      lexicalHelpItems: metadata.lexicalHelpItems || [],
      usedGlossHelp: metadata.usedGlossHelp || false,
      glossHelpItems: metadata.glossHelpItems || [],
      grammarStatus: validationResult.grammarStatus || validationResult.status,
      lexicalStatus: validationResult.lexicalStatus || "not_checked",
      spellingStatus: validationResult.spellingStatus || "not_checked",
      lexicalErrorTag: validationResult.lexicalErrorTag || null,
      aiExplanationShown: metadata.aiExplanationShown || false
    };

    this.state.attempts.push(attempt);
    moduleProgress.attempts += 1;
    moduleProgress[validationResult.status] += 1;

    const day = todayKey();
    if (!moduleProgress.daysPracticed.includes(day)) {
      moduleProgress.daysPracticed.push(day);
    }

    moduleProgress.completedExerciseIds = Array.from(
      new Set([...(moduleProgress.completedExerciseIds || []), exercise.id])
    );

    for (const tag of validationResult.errorTags || []) {
      this.state.weakRules[tag] = (this.state.weakRules[tag] || 0) + 1;
    }

    moduleProgress.masteryScore = this.calculateMastery(moduleProgress);
    this.save();
    return attempt;
  }

  calculateMastery(moduleProgress) {
    if (!moduleProgress.attempts) return 0;
    const weightedScore = moduleProgress.correct + moduleProgress.almost * 0.5;
    return clamp(weightedScore / moduleProgress.attempts, 0, 1);
  }

  analyzeModuleMastery(moduleId = this.getCurrentModuleId()) {
    const moduleProgress = ensureModule(this.state, moduleId);
    const attempts = this.state.attempts.filter((attempt) => attempt.moduleId === moduleId);
    const correctCount = attempts.filter((attempt) => attempt.status === "correct").length;
    const almostCount = attempts.filter((attempt) => attempt.status === "almost").length;
    const wrongCount = attempts.filter((attempt) => attempt.status === "wrong").length;
    const total = correctCount + almostCount + wrongCount;
    const masteryPercent = total ? Math.round(((correctCount + almostCount * 0.5) / total) * 100) : Math.round(moduleProgress.masteryScore * 100);
    const errorCounts = attempts.reduce((counts, attempt) => {
      for (const tag of attempt.errorTags || []) {
        counts[tag] = (counts[tag] || 0) + 1;
      }
      return counts;
    }, {});
    const weakErrorTags = Object.entries(errorCounts)
      .filter(([, count]) => count >= 1)
      .sort((a, b) => b[1] - a[1])
      .map(([tag, count]) => ({ tag, count, priority: count >= 3 }));
    const masteredErrorTags = Object.entries(errorCounts)
      .filter(([tag]) => {
        const recent = attempts.filter((attempt) => (attempt.errorTags || []).includes(tag)).slice(-3);
        return recent.length > 0 && recent.every((attempt) => attempt.status === "correct");
      })
      .map(([tag]) => tag);
    const priorityWeakPoint = weakErrorTags.some((item) => item.priority);
    const needsReview = masteryPercent < 85 || almostCount > 0 || wrongCount > 0 || priorityWeakPoint;
    const recommendedNextDifficulty = masteryPercent >= 85 && !priorityWeakPoint
      ? 4
      : masteryPercent >= 70
        ? 2
        : 1;

    return {
      correctCount,
      almostCount,
      wrongCount,
      masteryPercent,
      weakErrorTags,
      masteredErrorTags,
      needsReview,
      recommendedNextDifficulty
    };
  }

  getSummaryDecision(moduleId = this.getCurrentModuleId()) {
    const mastery = this.analyzeModuleMastery(moduleId);
    const priorityWeak = mastery.weakErrorTags.filter((item) => item.priority);
    if (priorityWeak.length >= 2 || (mastery.wrongCount >= 4 && mastery.masteryPercent < 70)) {
      return {
        action: "return_to_lesson",
        labelPl: "Wróć do lekcji",
        reasonPl: "Pojawiło się kilka powtarzalnych błędów koncepcyjnych. Najpierw odśwież reguły."
      };
    }
    if (mastery.masteryPercent < 70) {
      return {
        action: "review_now",
        labelPl: "Zrób powtórkę teraz",
        reasonPl: "Wynik jest jeszcze zbyt niski, żeby bezpiecznie iść dalej."
      };
    }
    if (mastery.masteryPercent < 85 || priorityWeak.length) {
      return {
        action: "review_tomorrow",
        labelPl: "Powtórz krótko jutro",
        reasonPl: priorityWeak.length
          ? `Priorytet: ${priorityWeak.map((item) => item.tag).join(", ")}.`
          : "Materiał jest blisko opanowania, ale warto wrócić do niego krótko jutro."
      };
    }
    if (mastery.wrongCount <= 2) {
      return {
        action: "continue",
        labelPl: "Przejdź dalej",
        reasonPl: "Wynik jest stabilny. Możesz przejść do kolejnego modułu."
      };
    }
    return {
      action: "review_tomorrow",
      labelPl: "Powtórz krótko jutro",
      reasonPl: "Mastery jest wysokie, ale błędy sugerują krótką powtórkę."
    };
  }

  reset() {
    this.state = clone(DEFAULT_PROGRESS);
    this.save();
  }

  resetActiveProfile() {
    this.state = clone(DEFAULT_PROGRESS);
    this.root.profiles[this.root.activeProfileId] = this.state;
    this.save();
  }
}
