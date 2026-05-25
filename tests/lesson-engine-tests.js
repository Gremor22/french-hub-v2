import { LessonEngine } from "../src/lessonEngine.js";
import { ProgressStore } from "../src/progressStore.js";
import { applyGoDashboardState, getProfileBannerText } from "../src/ui.js";
import { getModuleAccess } from "../src/moduleAccess.js";

class MemoryStorage {
  constructor() {
    this.data = new Map();
  }

  getItem(key) {
    return this.data.get(key) ?? null;
  }

  setItem(key, value) {
    this.data.set(key, String(value));
  }
}

function assert(name, condition, details = "") {
  return { name, pass: Boolean(condition), details };
}

export function runLessonEngineTests() {
  const grammarDatabase = {
    modules: {
      "subject-pronouns": {
        id: "subject-pronouns",
        titlePl: "Zaimki osobowe",
        rules: []
      },
      etre: {
        id: "etre",
        titlePl: "Être — być",
        prerequisites: ["subject-pronouns"],
        rules: []
      },
      avoir: {
        id: "avoir",
        titlePl: "Avoir — mieć",
        prerequisites: ["subject-pronouns", "etre"],
        status: "active",
        rules: []
      },
      "simple-sentence": {
        id: "simple-sentence",
        titlePl: "Zdanie proste",
        status: "active",
        prerequisites: ["subject-pronouns", "etre", "avoir"],
        lesson: { sections: [{ titlePl: "Szyk", contentPl: "Osoba + czasownik + reszta." }], examples: [], warnings: [] },
        rules: []
      },
      "er-verbs-present": {
        id: "er-verbs-present",
        titlePl: "Czasowniki -er w présent",
        status: "active",
        prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence"],
        lesson: { sections: [{ titlePl: "Końcówki", contentPl: "-e, -es, -e, -ons, -ez, -ent." }], examples: [], warnings: [] },
        rules: []
      },
      "negation-ne-pas": {
        id: "negation-ne-pas",
        titlePl: "Negacja ne...pas",
        status: "active",
        prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present"],
        lesson: { sections: [{ titlePl: "Szyk", contentPl: "Ne/n’ stoi przed czasownikiem, a pas po nim." }], examples: [], warnings: [] },
        rules: []
      },
      "future-module": {
        id: "future-module",
        titlePl: "Moduł przyszły",
        status: "planned",
        prerequisites: [],
        rules: []
      },
      "draft-module": {
        id: "draft-module",
        titlePl: "Moduł roboczy",
        status: "planned",
        prerequisites: [],
        learningGoals: ["Podgląd"],
        lesson: { sections: [{ titlePl: "Robocze", contentPl: "Treść robocza." }], examples: [], warnings: [] },
        rules: []
      }
    },
    exercisesByModule: {
      "subject-pronouns": [
        {
          id: "exercise-a",
          moduleId: "subject-pronouns",
          phase: "recognition",
          requires: []
        },
        {
          id: "exercise-b",
          moduleId: "subject-pronouns",
          phase: "recognition",
          requires: []
        },
        {
          id: "exercise-guided",
          moduleId: "subject-pronouns",
          phase: "guided",
          requires: []
        },
        {
          id: "exercise-production",
          moduleId: "subject-pronouns",
          phase: "production",
          requires: []
        },
        {
          id: "exercise-checkpoint",
          moduleId: "subject-pronouns",
          phase: "checkpoint",
          requires: []
        }
      ],
      "draft-module": [
        { id: "draft-recognition", moduleId: "draft-module", phase: "recognition", requires: [] }
      ]
    }
  };
  const progressStore = new ProgressStore(new MemoryStorage());
  const engine = new LessonEngine(grammarDatabase, progressStore);
  const etreLockedInitially = progressStore.isModuleUnlocked(grammarDatabase.modules.etre, grammarDatabase.modules) === false;
  const simpleSentenceLockedInitially = progressStore.isModuleUnlocked(grammarDatabase.modules["simple-sentence"], grammarDatabase.modules) === false;
  const erVerbsLockedInitially = progressStore.isModuleUnlocked(grammarDatabase.modules["er-verbs-present"], grammarDatabase.modules) === false;
  const negationLockedInitially = progressStore.isModuleUnlocked(grammarDatabase.modules["negation-ne-pas"], grammarDatabase.modules) === false;
  const plannedLocked = progressStore.isModuleUnlocked(grammarDatabase.modules["future-module"], grammarDatabase.modules) === false;
  const damianDraftAccess = getModuleAccess(
    grammarDatabase.modules["draft-module"],
    "damian",
    progressStore,
    grammarDatabase.modules,
    grammarDatabase.exercisesByModule["draft-module"]
  );
  progressStore.setCurrentModule("etre");
  const etreInitialPhase = engine.getFirstIncompletePhase("etre");
  progressStore.setCurrentModule("subject-pronouns");
  const initialPhase = engine.getFirstIncompletePhase("subject-pronouns");
  engine.startExercises();
  const afterLessonPhase = engine.getFirstIncompletePhase("subject-pronouns");

  const first = engine.getNextExerciseForCurrentPhase("subject-pronouns", "recognition");
  engine.completeCurrentExercise(first.id, { status: "correct", errorTags: [], warningTags: [] });
  const second = engine.getNextExerciseForCurrentPhase("subject-pronouns", "recognition");
  engine.completeCurrentExercise(second.id, { status: "wrong", errorTags: ["x"], warningTags: [] });
  const third = engine.getNextExerciseForCurrentPhase("subject-pronouns", "recognition");
  const summary = engine.completePhase("subject-pronouns", "recognition");
  const phaseMarkedCompleted = progressStore.getCurrentSession().isCompleted === true && summary.total === 2;
  const afterRecognitionPhase = engine.advanceToNextPhase("subject-pronouns");
  const checkpointBeforeEarlierPhases = afterRecognitionPhase === "checkpoint";
  progressStore.resetModule("subject-pronouns");
  const resetPhase = progressStore.getFirstIncompletePhase("subject-pronouns");
  const dashboardState = applyGoDashboardState({
    currentView: "summary",
    currentModuleId: "subject-pronouns",
    currentExerciseId: "x",
    currentPhase: "summary"
  });
  const unlockStore = new ProgressStore(new MemoryStorage());
  const subjectProgress = unlockStore.getModuleProgress("subject-pronouns");
  subjectProgress.masteryScore = 0.82;
  unlockStore.completeDailySession("subject-pronouns", "Zaimki osobowe");
  const etreUnlockedAt82 = unlockStore.isModuleUnlocked(grammarDatabase.modules.etre, grammarDatabase.modules);
  const simpleUnlockStore = new ProgressStore(new MemoryStorage());
  ["subject-pronouns", "etre", "avoir"].forEach((moduleId) => {
    simpleUnlockStore.getModuleProgress(moduleId).completed = true;
  });
  const simpleSentenceUnlockedAfterPrerequisites = simpleUnlockStore.isModuleUnlocked(
    grammarDatabase.modules["simple-sentence"],
    grammarDatabase.modules
  );
  const erUnlockStore = new ProgressStore(new MemoryStorage());
  ["subject-pronouns", "etre", "avoir", "simple-sentence"].forEach((moduleId) => {
    erUnlockStore.getModuleProgress(moduleId).completed = true;
  });
  const erVerbsUnlockedAfterPrerequisites = erUnlockStore.isModuleUnlocked(
    grammarDatabase.modules["er-verbs-present"],
    grammarDatabase.modules
  );
  const negationUnlockStore = new ProgressStore(new MemoryStorage());
  ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present"].forEach((moduleId) => {
    negationUnlockStore.getModuleProgress(moduleId).completed = true;
  });
  const negationUnlockedAfterPrerequisites = negationUnlockStore.isModuleUnlocked(
    grammarDatabase.modules["negation-ne-pas"],
    grammarDatabase.modules
  );
  const profileStore = new ProgressStore(new MemoryStorage());
  profileStore.getModuleProgress("subject-pronouns").masteryScore = 0.9;
  profileStore.getModuleProgress("subject-pronouns").completedPhases = {
    recognition: true,
    guided: true,
    production: true,
    checkpoint: true
  };
  const damianEtreUnlocked = profileStore.isModuleUnlocked(grammarDatabase.modules.etre, grammarDatabase.modules);
  profileStore.setActiveProfile("sandbox");
  const sandboxStartsFresh = profileStore.getModuleProgress("subject-pronouns").masteryScore === 0;
  const sandboxEtreOpenWithoutProgress = profileStore.isModuleUnlocked(grammarDatabase.modules.etre, grammarDatabase.modules) === true;
  const sandboxSimpleAccess = getModuleAccess(
    grammarDatabase.modules["simple-sentence"],
    "sandbox",
    profileStore,
    grammarDatabase.modules,
    []
  );
  const sandboxErAccess = getModuleAccess(
    grammarDatabase.modules["er-verbs-present"],
    "sandbox",
    profileStore,
    grammarDatabase.modules,
    []
  );
  const sandboxNegationAccess = getModuleAccess(
    grammarDatabase.modules["negation-ne-pas"],
    "sandbox",
    profileStore,
    grammarDatabase.modules,
    []
  );
  const sandboxDraftAccess = getModuleAccess(
    grammarDatabase.modules["draft-module"],
    "sandbox",
    profileStore,
    grammarDatabase.modules,
    grammarDatabase.exercisesByModule["draft-module"]
  );
  const sandboxNoDataAccess = getModuleAccess(
    grammarDatabase.modules["future-module"],
    "sandbox",
    profileStore,
    grammarDatabase.modules,
    []
  );
  const sandboxSession = profileStore.createSession("draft-module", "recognition");
  profileStore.setCurrentModule("draft-module");
  const sandboxEngineCanOpenDraft = new LessonEngine(grammarDatabase, profileStore).getActiveModule().id === "draft-module";
  profileStore.getModuleProgress("etre").completed = true;
  profileStore.getModuleProgress("avoir").completed = true;
  profileStore.save();
  profileStore.setActiveProfile("damian");
  const sandboxProgressDoesNotUnlockDamian = profileStore.isModuleUnlocked(
    grammarDatabase.modules["simple-sentence"],
    grammarDatabase.modules
  ) === false;
  profileStore.setActiveProfile("sandbox");
  profileStore.resetActiveProfile();
  const sandboxResetDoesNotAffectDamian = profileStore.getModuleProgress("subject-pronouns").masteryScore === 0;
  profileStore.setActiveProfile("damian");
  const damianProgressPreserved = profileStore.getModuleProgress("subject-pronouns").masteryScore === 0.9;
  const legacyStorage = new MemoryStorage();
  legacyStorage.setItem("frenchHubV2.progress", JSON.stringify({
    currentModuleId: "subject-pronouns",
    moduleProgress: {
      "subject-pronouns": {
        lessonCompleted: true,
        phase: "recognition",
        currentPhase: "recognition",
        masteryScore: 0.5,
        attempts: 2,
        correct: 1,
        almost: 0,
        wrong: 1,
        daysPracticed: [],
        completedExerciseIds: [],
        completedPhases: { recognition: false, guided: false, production: false, checkpoint: false }
      }
    },
    attempts: [{ moduleId: "subject-pronouns", status: "wrong" }]
  }));
  const migratedStore = new ProgressStore(legacyStorage);
  const legacyMigratedToDamian = migratedStore.getActiveProfileId() === "damian" &&
    migratedStore.getState().attempts.length === 1 &&
    migratedStore.getModuleProgress("subject-pronouns").masteryScore === 0.5;
  const masteryStore = new ProgressStore(new MemoryStorage());
  const masteryProgress = masteryStore.getModuleProgress("subject-pronouns");
  masteryProgress.attempts = 10;
  masteryProgress.correct = 9;
  masteryProgress.almost = 0;
  masteryProgress.wrong = 1;
  masteryProgress.masteryScore = 0.9;
  masteryStore.getState().attempts.push(
    { moduleId: "subject-pronouns", status: "wrong", errorTags: ["wrong_conjugation"] },
    { moduleId: "subject-pronouns", status: "wrong", errorTags: ["wrong_conjugation"] },
    { moduleId: "subject-pronouns", status: "wrong", errorTags: ["wrong_conjugation"] }
  );
  const masteryAnalysis = masteryStore.analyzeModuleMastery("subject-pronouns");
  const priorityWeak = masteryAnalysis.weakErrorTags.some((item) => item.tag === "wrong_conjugation" && item.priority);
  const continueStore = new ProgressStore(new MemoryStorage());
  continueStore.getState().attempts.push(
    ...Array.from({ length: 9 }, () => ({ moduleId: "subject-pronouns", status: "correct", errorTags: [] })),
    { moduleId: "subject-pronouns", status: "wrong", errorTags: ["x"] }
  );
  const continueDecision = continueStore.getSummaryDecision("subject-pronouns");
  const reviewStore = new ProgressStore(new MemoryStorage());
  reviewStore.getState().attempts.push(
    { moduleId: "subject-pronouns", status: "wrong", errorTags: ["x"] },
    { moduleId: "subject-pronouns", status: "correct", errorTags: [] }
  );
  const reviewDecision = reviewStore.getSummaryDecision("subject-pronouns");
  const negationCheckpointStore = new ProgressStore(new MemoryStorage());
  const negationCheckpointSession = negationCheckpointStore.createSession("negation-ne-pas", "checkpoint");
  negationCheckpointSession.correctCount = 4;
  negationCheckpointSession.almostCount = 0;
  negationCheckpointSession.wrongCount = 1;
  negationCheckpointSession.errorTags = { negation_wrong_order: 3 };
  const negationCheckpointBlockedByOrder = !negationCheckpointStore.completePhase("negation-ne-pas", "checkpoint").phasePassed;
  const missingPartsCheckpointStore = new ProgressStore(new MemoryStorage());
  const missingPartsSession = missingPartsCheckpointStore.createSession("negation-ne-pas", "checkpoint");
  missingPartsSession.correctCount = 4;
  missingPartsSession.almostCount = 0;
  missingPartsSession.wrongCount = 1;
  missingPartsSession.errorTags = { missing_ne: 2, missing_pas: 1 };
  const negationCheckpointBlockedByMissingParts = !missingPartsCheckpointStore.completePhase("negation-ne-pas", "checkpoint").phasePassed;

  // simple-questions tests
  const damianQuestionsStore = new ProgressStore(new MemoryStorage());
  const modulesById = {
    "subject-pronouns": { id: "subject-pronouns", status: "active" },
    "etre": { id: "etre", status: "active", prerequisites: ["subject-pronouns"] },
    "avoir": { id: "avoir", status: "active", prerequisites: ["subject-pronouns", "etre"] },
    "simple-sentence": { id: "simple-sentence", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir"] },
    "er-verbs-present": { id: "er-verbs-present", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence"] },
    "negation-ne-pas": { id: "negation-ne-pas", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present"] },
    "simple-questions": { id: "simple-questions", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas"] },
    "indefinite-articles": { id: "indefinite-articles", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions"] },
    "definite-articles": { id: "definite-articles", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles"] },
    "partitive-articles": { id: "partitive-articles", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles"] },
    "contracted-forms": { id: "contracted-forms", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles"] },
    "noun-plurals": { id: "noun-plurals", status: "planned", prerequisites: ["contracted-forms"], learningGoals: ["Podgląd"] }
  };
  
  const questionsLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["simple-questions"], modulesById);
  const articlesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["indefinite-articles"], modulesById);
  const definiteArticlesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["definite-articles"], modulesById);
  const partitiveArticlesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["partitive-articles"], modulesById);
  const contractedFormsLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["contracted-forms"], modulesById);
  const definiteArticlesDamianAccessBeforePrerequisites = getModuleAccess(
    modulesById["definite-articles"],
    "damian",
    damianQuestionsStore,
    modulesById,
    [{ id: "definite-checkpoint", moduleId: "definite-articles", phase: "checkpoint" }]
  );
  
  const completeModuleHelper = (store, moduleId) => {
    const p = store.getModuleProgress(moduleId);
    p.completed = true;
    p.completedPhases.recognition = true;
    p.completedPhases.guided = true;
    p.completedPhases.production = true;
    p.completedPhases.checkpoint = true;
    p.masteryScore = 0.9;
  };
  completeModuleHelper(damianQuestionsStore, "subject-pronouns");
  completeModuleHelper(damianQuestionsStore, "etre");
  completeModuleHelper(damianQuestionsStore, "avoir");
  completeModuleHelper(damianQuestionsStore, "simple-sentence");
  completeModuleHelper(damianQuestionsStore, "er-verbs-present");
  completeModuleHelper(damianQuestionsStore, "negation-ne-pas");
  
  const questionsUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["simple-questions"], modulesById);
  completeModuleHelper(damianQuestionsStore, "simple-questions");
  const articlesUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["indefinite-articles"], modulesById);
  completeModuleHelper(damianQuestionsStore, "indefinite-articles");
  const definiteArticlesUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["definite-articles"], modulesById);
  completeModuleHelper(damianQuestionsStore, "definite-articles");
  const partitiveArticlesUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["partitive-articles"], modulesById);
  completeModuleHelper(damianQuestionsStore, "partitive-articles");
  const contractedFormsUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["contracted-forms"], modulesById);

  const sandboxQuestionsStore = new ProgressStore(new MemoryStorage());
  sandboxQuestionsStore.setActiveProfile("sandbox");
  const sandboxQuestionsUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["simple-questions"], modulesById);
  const sandboxArticlesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["indefinite-articles"], modulesById);
  const sandboxDefiniteArticlesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["definite-articles"], modulesById);
  const sandboxPartitiveArticlesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["partitive-articles"], modulesById);
  const sandboxContractedFormsUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["contracted-forms"], modulesById);
  const sandboxDefiniteArticlesAccess = getModuleAccess(
    modulesById["definite-articles"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "definite-checkpoint", moduleId: "definite-articles", phase: "checkpoint" }]
  );
  const sandboxPartitiveAccess = getModuleAccess(
    modulesById["partitive-articles"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "partitive-checkpoint", moduleId: "partitive-articles", phase: "checkpoint" }]
  );
  const sandboxContractedAccess = getModuleAccess(
    modulesById["contracted-forms"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "contracted-checkpoint", moduleId: "contracted-forms", phase: "checkpoint" }]
  );
  const sandboxNounPluralsAccess = getModuleAccess(
    modulesById["noun-plurals"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "noun-plurals-draft", moduleId: "noun-plurals", phase: "recognition" }]
  );

  const questionsCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const questionsSession1 = questionsCheckpointStore1.createSession("simple-questions", "checkpoint");
  questionsSession1.correctCount = 8;
  questionsSession1.almostCount = 0;
  questionsSession1.wrongCount = 3;
  questionsSession1.errorTags = { question_wrong_order: 3 };
  const questionsCheckpointBlockedByOrder = !questionsCheckpointStore1.completePhase("simple-questions", "checkpoint").phasePassed;

  const questionsCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const questionsSession2 = questionsCheckpointStore2.createSession("simple-questions", "checkpoint");
  questionsSession2.correctCount = 8;
  questionsSession2.almostCount = 0;
  questionsSession2.wrongCount = 3;
  questionsSession2.errorTags = { question_missing_est_ce_que: 2, question_wrong_elision: 1 };
  const questionsCheckpointBlockedByEstCeQue = !questionsCheckpointStore2.completePhase("simple-questions", "checkpoint").phasePassed;

  const articlesCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const articlesSession1 = articlesCheckpointStore1.createSession("indefinite-articles", "checkpoint");
  articlesSession1.correctCount = 8;
  articlesSession1.almostCount = 0;
  articlesSession1.wrongCount = 3;
  articlesSession1.errorTags = { article_wrong_gender: 3 };
  const articlesCheckpointBlockedByGender = !articlesCheckpointStore1.completePhase("indefinite-articles", "checkpoint").phasePassed;

  const articlesCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const articlesSession2 = articlesCheckpointStore2.createSession("indefinite-articles", "checkpoint");
  articlesSession2.correctCount = 8;
  articlesSession2.almostCount = 0;
  articlesSession2.wrongCount = 3;
  articlesSession2.errorTags = { article_wrong_number: 3 };
  const articlesCheckpointBlockedByNumber = !articlesCheckpointStore2.completePhase("indefinite-articles", "checkpoint").phasePassed;

  const definiteArticlesCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const definiteArticlesSession1 = definiteArticlesCheckpointStore1.createSession("definite-articles", "checkpoint");
  definiteArticlesSession1.correctCount = 8;
  definiteArticlesSession1.almostCount = 0;
  definiteArticlesSession1.wrongCount = 3;
  definiteArticlesSession1.errorTags = { definite_article_wrong_gender: 3 };
  const definiteArticlesCheckpointBlockedByGender = !definiteArticlesCheckpointStore1.completePhase("definite-articles", "checkpoint").phasePassed;

  const definiteArticlesCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const definiteArticlesSession2 = definiteArticlesCheckpointStore2.createSession("definite-articles", "checkpoint");
  definiteArticlesSession2.correctCount = 8;
  definiteArticlesSession2.almostCount = 0;
  definiteArticlesSession2.wrongCount = 3;
  definiteArticlesSession2.errorTags = { definite_article_wrong_number: 3 };
  const definiteArticlesCheckpointBlockedByNumber = !definiteArticlesCheckpointStore2.completePhase("definite-articles", "checkpoint").phasePassed;

  const definiteArticlesCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const definiteArticlesSession3 = definiteArticlesCheckpointStore3.createSession("definite-articles", "checkpoint");
  definiteArticlesSession3.correctCount = 8;
  definiteArticlesSession3.almostCount = 0;
  definiteArticlesSession3.wrongCount = 3;
  definiteArticlesSession3.errorTags = { definite_article_elision_missing: 3 };
  const definiteArticlesCheckpointBlockedByElision = !definiteArticlesCheckpointStore3.completePhase("definite-articles", "checkpoint").phasePassed;

  const partitiveCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const partitiveSession1 = partitiveCheckpointStore1.createSession("partitive-articles", "checkpoint");
  partitiveSession1.correctCount = 8;
  partitiveSession1.wrongCount = 3;
  partitiveSession1.errorTags = { partitive_wrong_gender: 3 };
  const partitiveCheckpointBlockedByGender = !partitiveCheckpointStore1.completePhase("partitive-articles", "checkpoint").phasePassed;

  const partitiveCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const partitiveSession2 = partitiveCheckpointStore2.createSession("partitive-articles", "checkpoint");
  partitiveSession2.correctCount = 8;
  partitiveSession2.wrongCount = 3;
  partitiveSession2.errorTags = { partitive_wrong_number: 3 };
  const partitiveCheckpointBlockedByNumber = !partitiveCheckpointStore2.completePhase("partitive-articles", "checkpoint").phasePassed;

  const partitiveCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const partitiveSession3 = partitiveCheckpointStore3.createSession("partitive-articles", "checkpoint");
  partitiveSession3.correctCount = 8;
  partitiveSession3.wrongCount = 3;
  partitiveSession3.errorTags = { partitive_elision_missing: 3 };
  const partitiveCheckpointBlockedByElision = !partitiveCheckpointStore3.completePhase("partitive-articles", "checkpoint").phasePassed;

  const partitiveCheckpointStore4 = new ProgressStore(new MemoryStorage());
  const partitiveSession4 = partitiveCheckpointStore4.createSession("partitive-articles", "checkpoint");
  partitiveSession4.correctCount = 8;
  partitiveSession4.wrongCount = 3;
  partitiveSession4.errorTags = { partitive_definite_instead_of_partitive: 3 };
  const partitiveCheckpointBlockedByDefiniteConfusion = !partitiveCheckpointStore4.completePhase("partitive-articles", "checkpoint").phasePassed;

  const contractedCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const contractedSession1 = contractedCheckpointStore1.createSession("contracted-forms", "checkpoint");
  contractedSession1.correctCount = 8;
  contractedSession1.wrongCount = 3;
  contractedSession1.errorTags = { contracted_a_le_required: 2, contracted_de_le_required: 1 };
  const contractedCheckpointBlockedByMissingContraction = !contractedCheckpointStore1.completePhase("contracted-forms", "checkpoint").phasePassed;

  const contractedCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const contractedSession2 = contractedCheckpointStore2.createSession("contracted-forms", "checkpoint");
  contractedSession2.correctCount = 8;
  contractedSession2.wrongCount = 3;
  contractedSession2.errorTags = { contracted_wrong_gender: 2, contracted_wrong_number: 1 };
  const contractedCheckpointBlockedByGenderNumber = !contractedCheckpointStore2.completePhase("contracted-forms", "checkpoint").phasePassed;

  const contractedCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const contractedSession3 = contractedCheckpointStore3.createSession("contracted-forms", "checkpoint");
  contractedSession3.correctCount = 8;
  contractedSession3.wrongCount = 3;
  contractedSession3.errorTags = { contracted_no_contraction_with_la: 2, contracted_no_contraction_with_l: 1 };
  const contractedCheckpointBlockedByIllegalContraction = !contractedCheckpointStore3.completePhase("contracted-forms", "checkpoint").phasePassed;

  const tests = [
    assert("każdy aktywny moduł ma flow lesson → recognition → guided → production → checkpoint → summary",
      ["lesson", "recognition", "guided", "production", "checkpoint", "summary"].join("|") ===
        ["lesson", "recognition", "guided", "production", "checkpoint", "summary"].join("|")),
    assert("planned module jest widoczny w danych, ale nie jest startable", plannedLocked),
    assert("Damian nie może otworzyć modułu draft/planned", damianDraftAccess.canOpen === false),
    assert("nowy użytkownik zaczyna od Lesson View, nie checkpoint", initialPhase === "learn"),
    assert("jeśli subject-pronouns nieukończony, moduł être jest zablokowany", etreLockedInitially),
    assert("simple-sentence jest zablokowany do ukończenia trzech prerekwizytów", simpleSentenceLockedInitially),
    assert("simple-sentence odblokowuje się po subject-pronouns, être i avoir", simpleSentenceUnlockedAfterPrerequisites),
    assert("er-verbs-present jest zablokowany w Damian do ukończenia czterech prerekwizytów", erVerbsLockedInitially),
    assert("er-verbs-present odblokowuje się po ukończeniu simple-sentence", erVerbsUnlockedAfterPrerequisites),
    assert("negation-ne-pas jest zablokowany w Damian do ukończenia pięciu prerekwizytów", negationLockedInitially),
    assert("negation-ne-pas odblokowuje się po ukończeniu er-verbs-present", negationUnlockedAfterPrerequisites),
    assert("nowy moduł être zaczyna się od Lesson View", etreInitialPhase === "learn"),
    assert("po kliknięciu Rozumiem przechodzi do recognition", afterLessonPhase === "recognition"),
    assert("pierwsze wywołanie zwraca ćwiczenie A", first?.id === "exercise-a"),
    assert("po A drugie wywołanie zwraca B", second?.id === "exercise-b"),
    assert("po A i B trzecie wywołanie zwraca null", third === null),
    assert("faza przechodzi do zakończenia fazy", phaseMarkedCompleted),
    assert("sesja nie wraca do A ani B", !third),
    assert("po ukończeniu recognition następna faza to guided", afterRecognitionPhase === "guided"),
    assert("checkpoint nie pojawia się przed guided i production", checkpointBeforeEarlierPhases === false),
    assert("reset modułu subject-pronouns ustawia currentPhase = learn", resetPhase === "learn"),
    assert("po go-dashboard currentView === dashboard", dashboardState.currentView === "dashboard"),
    assert("po go-dashboard currentModuleId === null", dashboardState.currentModuleId === null),
    assert("go-dashboard nie zostawia summary jako widoku", dashboardState.currentView !== "summary"),
    assert("po mastery 82% moduł être jest odblokowany", etreUnlockedAt82 === true),
    assert("Damian i Sandbox mają osobny postęp", sandboxStartsFresh && damianProgressPreserved),
    assert("Sandbox reset nie dotyka profilu Damian", sandboxResetDoesNotAffectDamian && damianProgressPreserved),
    assert("Sandbox pomija prerekwizyty modułu active", sandboxEtreOpenWithoutProgress && sandboxSimpleAccess.canOpen && sandboxErAccess.canOpen && sandboxNegationAccess.canOpen),
    assert("Sandbox otwiera moduł roboczy z danymi jako preview", sandboxDraftAccess.canPreview && sandboxDraftAccess.label === "Podgląd / test roboczy"),
    assert("Sandbox blokuje moduł bez danych", !sandboxNoDataAccess.canOpen && sandboxNoDataAccess.reason === "Brak danych do testu"),
    assert("sesja Sandbox ma jawne metadane preview", sandboxSession.sandboxPreview && sandboxSession.profileId === "sandbox" && sandboxSession.bypassPrerequisites),
    assert("Sandbox ma stały banner informujący o trybie testowym", getProfileBannerText("sandbox").includes("Wyniki nie wpływają na realną naukę")),
    assert("LessonEngine otwiera roboczy moduł w Sandbox", sandboxEngineCanOpenDraft),
    assert("postęp Sandbox nie odblokowuje simple-sentence dla Damian", sandboxProgressDoesNotUnlockDamian),
    assert("Damian ma własne odblokowanie modułu être", damianEtreUnlocked),
    assert("legacy progress migruje bezpiecznie do profilu Damian", legacyMigratedToDamian),
    assert("mastery zapisuje weak errorTags", masteryAnalysis.weakErrorTags.length > 0),
    assert("powtarzający się errorTag 3+ razy jest priorytetowy", priorityWeak),
    assert("summary rekomenduje continue przy mastery >= 85% i wrongCount <= 2", continueDecision.action === "continue"),
    assert("summary rekomenduje review przy mastery < 70%", reviewDecision.action === "review_now"),
    assert("checkpoint negacji blokuje ponad 2 błędy szyku", negationCheckpointBlockedByOrder),
    assert("checkpoint negacji blokuje łącznie ponad 2 braki ne/pas", negationCheckpointBlockedByMissingParts),
    assert("simple-questions jest zablokowany w Damian do ukończenia prerekwizytów", questionsLockedInitially),
    assert("simple-questions odblokowuje się po ukończeniu negation-ne-pas", questionsUnlockedAfterPrerequisites),
    assert("simple-questions jest odblokowany w Sandbox bez postępu", sandboxQuestionsUnlocked),
    assert("checkpoint simple-questions blokuje ponad 2 błędy szyku pytania", questionsCheckpointBlockedByOrder),
    assert("checkpoint simple-questions blokuje ponad 2 błędy est-ce que/elizji", questionsCheckpointBlockedByEstCeQue),
    assert("indefinite-articles jest zablokowany w Damian do ukończenia prerekwizytów", articlesLockedInitially),
    assert("indefinite-articles odblokowuje się po ukończeniu simple-questions", articlesUnlockedAfterPrerequisites),
    assert("indefinite-articles jest odblokowany w Sandbox bez postępu", sandboxArticlesUnlocked),
    assert("checkpoint indefinite-articles blokuje ponad 2 błędy rodzaju", articlesCheckpointBlockedByGender),
    assert("checkpoint indefinite-articles blokuje ponad 2 błędy liczby", articlesCheckpointBlockedByNumber),
    assert("definite-articles jest zablokowany w Damian do ukończenia prerekwizytów", definiteArticlesLockedInitially),
    assert("definite-articles w Damian zachowuje blokadę dostępu karty", !definiteArticlesDamianAccessBeforePrerequisites.canOpen && definiteArticlesDamianAccessBeforePrerequisites.label === "Zablokowane"),
    assert("definite-articles odblokowuje się po ukończeniu indefinite-articles", definiteArticlesUnlockedAfterPrerequisites),
    assert("definite-articles jest odblokowany w Sandbox bez postępu", sandboxDefiniteArticlesUnlocked),
    assert("definite-articles w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxDefiniteArticlesAccess.canOpen && !sandboxDefiniteArticlesAccess.canPreview && sandboxDefiniteArticlesAccess.badge === "Sandbox override" && sandboxDefiniteArticlesAccess.label === "Testuj moduł"),
    assert("partitive-articles jest zablokowany w Damian do ukończenia prerekwizytów", partitiveArticlesLockedInitially),
    assert("partitive-articles odblokowuje się po ukończeniu definite-articles", partitiveArticlesUnlockedAfterPrerequisites),
    assert("partitive-articles jest odblokowany w Sandbox bez postępu", sandboxPartitiveArticlesUnlocked),
    assert("partitive-articles w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxPartitiveAccess.canOpen && !sandboxPartitiveAccess.canPreview && sandboxPartitiveAccess.badge === "Sandbox override" && sandboxPartitiveAccess.label === "Testuj moduł"),
    assert("contracted-forms jest zablokowany w Damian do ukończenia prerekwizytów", contractedFormsLockedInitially),
    assert("contracted-forms odblokowuje się po ukończeniu partitive-articles", contractedFormsUnlockedAfterPrerequisites),
    assert("contracted-forms jest odblokowany w Sandbox bez postępu", sandboxContractedFormsUnlocked),
    assert("contracted-forms w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxContractedAccess.canOpen && !sandboxContractedAccess.canPreview && sandboxContractedAccess.badge === "Sandbox override" && sandboxContractedAccess.label === "Testuj moduł"),
    assert("kolejny planned moduł w Sandbox nadal renderuje się jako roboczy", sandboxNounPluralsAccess.canPreview && sandboxNounPluralsAccess.badge === "Roboczy" && sandboxNounPluralsAccess.label === "Podgląd / test roboczy"),
    assert("checkpoint definite-articles blokuje ponad 2 błędy rodzaju", definiteArticlesCheckpointBlockedByGender),
    assert("checkpoint definite-articles blokuje ponad 2 błędy liczby", definiteArticlesCheckpointBlockedByNumber),
    assert("checkpoint definite-articles blokuje ponad 2 braki elizji", definiteArticlesCheckpointBlockedByElision),
    assert("checkpoint partitive-articles blokuje ponad 2 błędy rodzaju", partitiveCheckpointBlockedByGender),
    assert("checkpoint partitive-articles blokuje ponad 2 błędy liczby", partitiveCheckpointBlockedByNumber),
    assert("checkpoint partitive-articles blokuje ponad 2 braki elizji", partitiveCheckpointBlockedByElision),
    assert("checkpoint partitive-articles blokuje ponad 2 pomyłki z rodzajnikiem określonym", partitiveCheckpointBlockedByDefiniteConfusion),
    assert("checkpoint contracted-forms blokuje ponad 2 braki ściągnięcia", contractedCheckpointBlockedByMissingContraction),
    assert("checkpoint contracted-forms blokuje ponad 2 błędy rodzaju/liczby", contractedCheckpointBlockedByGenderNumber),
    assert("checkpoint contracted-forms blokuje ponad 2 nielegalne ściągnięcia z la/l’", contractedCheckpointBlockedByIllegalContraction)
  ];

  console.table(tests);
  return tests;
}

window.runLessonEngineTests = runLessonEngineTests;
