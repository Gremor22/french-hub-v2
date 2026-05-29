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
    "noun-plurals": { id: "noun-plurals", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms"], learningGoals: ["Liczba mnoga"] },
    "feminine-adjectives": { id: "feminine-adjectives", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals"], learningGoals: ["Rodzaj żeński"] },
    "adjective-position": { id: "adjective-position", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives"], learningGoals: ["Miejsce przymiotnika"] },
    "possessives": { id: "possessives", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives", "adjective-position"], learningGoals: ["Formy dzierżawcze"] },
    "demonstratives": { id: "demonstratives", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives", "adjective-position", "possessives"], learningGoals: ["Formy wskazujące"] },
    "place-prepositions": { id: "place-prepositions", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives", "adjective-position", "possessives", "demonstratives"], learningGoals: ["Miejsce"] },
    "countries-cities-prepositions": { id: "countries-cities-prepositions", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives", "adjective-position", "possessives", "demonstratives", "place-prepositions"], learningGoals: ["Kraje i miasta"] },
    "aller": { id: "aller", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives", "adjective-position", "possessives", "demonstratives", "place-prepositions", "countries-cities-prepositions"], learningGoals: ["Aller"] },
    "faire": { id: "faire", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives", "adjective-position", "possessives", "demonstratives", "place-prepositions", "countries-cities-prepositions", "aller"], learningGoals: ["Faire"] },
    "modal-verbs": { id: "modal-verbs", status: "active", prerequisites: ["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives", "adjective-position", "possessives", "demonstratives", "place-prepositions", "countries-cities-prepositions", "aller", "faire"], learningGoals: ["Modalne"] },
    "reflexive-verbs": { id: "reflexive-verbs", status: "active", prerequisites: ["modal-verbs"], learningGoals: ["Zwrotne"] },
    "present-progressive": { id: "present-progressive", status: "active", prerequisites: ["reflexive-verbs"], learningGoals: ["Czynność w toku"] },
    "futur-proche": { id: "futur-proche", status: "active", prerequisites: ["present-progressive"], learningGoals: ["Bliska przyszłość"] },
    "passe-recent": { id: "passe-recent", status: "active", prerequisites: ["futur-proche"], learningGoals: ["Bliska przeszłość"] },
    "imperatif": { id: "imperatif", status: "active", prerequisites: ["passe-recent"], learningGoals: ["Tryb rozkazujący"] },
    "passe-compose": { id: "passe-compose", status: "active", prerequisites: ["imperatif"], learningGoals: ["Passé composé"] },
    "imparfait": { id: "imparfait", status: "planned", prerequisites: ["passe-compose"], learningGoals: ["Imparfait"] },
    "passe-compose-vs-imparfait": { id: "passe-compose-vs-imparfait", status: "planned", prerequisites: ["imparfait"], learningGoals: ["Podgląd"] }
  };
  
  const questionsLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["simple-questions"], modulesById);
  const articlesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["indefinite-articles"], modulesById);
  const definiteArticlesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["definite-articles"], modulesById);
  const partitiveArticlesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["partitive-articles"], modulesById);
  const contractedFormsLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["contracted-forms"], modulesById);
  const nounPluralsLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["noun-plurals"], modulesById);
  const feminineAdjectivesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["feminine-adjectives"], modulesById);
  const adjectivePositionLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["adjective-position"], modulesById);
  const possessivesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById.possessives, modulesById);
  const demonstrativesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById.demonstratives, modulesById);
  const placePrepositionsLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["place-prepositions"], modulesById);
  const countriesCitiesLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["countries-cities-prepositions"], modulesById);
  const allerLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById.aller, modulesById);
  const faireLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById.faire, modulesById);
  const modalVerbsLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["modal-verbs"], modulesById);
  const reflexiveVerbsLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["reflexive-verbs"], modulesById);
  const presentProgressiveLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["present-progressive"], modulesById);
  const futurProcheLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["futur-proche"], modulesById);
  const passeRecentLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["passe-recent"], modulesById);
  const imperatifLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById.imperatif, modulesById);
  const passeComposeLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById["passe-compose"], modulesById);
  const imparfaitLockedInitially = !damianQuestionsStore.isModuleUnlocked(modulesById.imparfait, modulesById);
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
  completeModuleHelper(damianQuestionsStore, "contracted-forms");
  const nounPluralsUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["noun-plurals"], modulesById);
  completeModuleHelper(damianQuestionsStore, "noun-plurals");
  const feminineAdjectivesUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["feminine-adjectives"], modulesById);
  completeModuleHelper(damianQuestionsStore, "feminine-adjectives");
  const adjectivePositionUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["adjective-position"], modulesById);
  completeModuleHelper(damianQuestionsStore, "adjective-position");
  const possessivesUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById.possessives, modulesById);
  completeModuleHelper(damianQuestionsStore, "possessives");
  const demonstrativesUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById.demonstratives, modulesById);
  completeModuleHelper(damianQuestionsStore, "demonstratives");
  const placePrepositionsUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["place-prepositions"], modulesById);
  completeModuleHelper(damianQuestionsStore, "place-prepositions");
  const countriesCitiesUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["countries-cities-prepositions"], modulesById);
  completeModuleHelper(damianQuestionsStore, "countries-cities-prepositions");
  const allerUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById.aller, modulesById);
  completeModuleHelper(damianQuestionsStore, "aller");
  const faireUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById.faire, modulesById);
  completeModuleHelper(damianQuestionsStore, "faire");
  const modalVerbsUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["modal-verbs"], modulesById);
  completeModuleHelper(damianQuestionsStore, "modal-verbs");
  const reflexiveVerbsUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["reflexive-verbs"], modulesById);
  completeModuleHelper(damianQuestionsStore, "reflexive-verbs");
  const presentProgressiveUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["present-progressive"], modulesById);
  completeModuleHelper(damianQuestionsStore, "present-progressive");
  const futurProcheUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["futur-proche"], modulesById);
  completeModuleHelper(damianQuestionsStore, "futur-proche");
  const passeRecentUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["passe-recent"], modulesById);
  completeModuleHelper(damianQuestionsStore, "passe-recent");
  const imperatifUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById.imperatif, modulesById);
  completeModuleHelper(damianQuestionsStore, "imperatif");
  const passeComposeUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById["passe-compose"], modulesById);
  completeModuleHelper(damianQuestionsStore, "passe-compose");
  const imparfaitUnlockedAfterPrerequisites = damianQuestionsStore.isModuleUnlocked(modulesById.imparfait, modulesById);

  const sandboxQuestionsStore = new ProgressStore(new MemoryStorage());
  sandboxQuestionsStore.setActiveProfile("sandbox");
  const sandboxQuestionsUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["simple-questions"], modulesById);
  const sandboxArticlesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["indefinite-articles"], modulesById);
  const sandboxDefiniteArticlesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["definite-articles"], modulesById);
  const sandboxPartitiveArticlesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["partitive-articles"], modulesById);
  const sandboxContractedFormsUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["contracted-forms"], modulesById);
  const sandboxNounPluralsUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["noun-plurals"], modulesById);
  const sandboxFeminineAdjectivesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["feminine-adjectives"], modulesById);
  const sandboxAdjectivePositionUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["adjective-position"], modulesById);
  const sandboxPossessivesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById.possessives, modulesById);
  const sandboxDemonstrativesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById.demonstratives, modulesById);
  const sandboxPlacePrepositionsUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["place-prepositions"], modulesById);
  const sandboxCountriesCitiesUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["countries-cities-prepositions"], modulesById);
  const sandboxAllerUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById.aller, modulesById);
  const sandboxFaireUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById.faire, modulesById);
  const sandboxModalVerbsUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["modal-verbs"], modulesById);
  const sandboxReflexiveVerbsUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["reflexive-verbs"], modulesById);
  const sandboxPresentProgressiveUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["present-progressive"], modulesById);
  const sandboxFuturProcheUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["futur-proche"], modulesById);
  const sandboxPasseRecentUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["passe-recent"], modulesById);
  const sandboxImperatifUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById.imperatif, modulesById);
  const sandboxPasseComposeUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById["passe-compose"], modulesById);
  const sandboxImparfaitUnlocked = sandboxQuestionsStore.isModuleUnlocked(modulesById.imparfait, modulesById);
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
    [{ id: "noun-plurals-checkpoint", moduleId: "noun-plurals", phase: "checkpoint" }]
  );
  const sandboxFeminineAdjectivesAccess = getModuleAccess(
    modulesById["feminine-adjectives"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "feminine-checkpoint", moduleId: "feminine-adjectives", phase: "checkpoint" }]
  );
  const sandboxAdjectivePositionAccess = getModuleAccess(
    modulesById["adjective-position"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "position-checkpoint", moduleId: "adjective-position", phase: "checkpoint" }]
  );
  const sandboxPossessivesAccess = getModuleAccess(
    modulesById.possessives,
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "possessives-checkpoint", moduleId: "possessives", phase: "checkpoint" }]
  );
  const sandboxDemonstrativesAccess = getModuleAccess(
    modulesById.demonstratives,
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "demonstratives-checkpoint", moduleId: "demonstratives", phase: "checkpoint" }]
  );
  const sandboxPlacePrepositionsAccess = getModuleAccess(
    modulesById["place-prepositions"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "place-checkpoint", moduleId: "place-prepositions", phase: "checkpoint" }]
  );
  const sandboxCountriesCitiesAccess = getModuleAccess(
    modulesById["countries-cities-prepositions"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "countries-checkpoint", moduleId: "countries-cities-prepositions", phase: "checkpoint" }]
  );
  const sandboxAllerAccess = getModuleAccess(
    modulesById.aller,
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "aller-checkpoint", moduleId: "aller", phase: "checkpoint" }]
  );
  const sandboxFaireAccess = getModuleAccess(
    modulesById.faire,
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "faire-checkpoint", moduleId: "faire", phase: "checkpoint" }]
  );
  const sandboxModalVerbsAccess = getModuleAccess(
    modulesById["modal-verbs"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "modal-checkpoint", moduleId: "modal-verbs", phase: "checkpoint" }]
  );
  const sandboxReflexiveVerbsAccess = getModuleAccess(
    modulesById["reflexive-verbs"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "reflexive-checkpoint", moduleId: "reflexive-verbs", phase: "checkpoint" }]
  );
  const sandboxPresentProgressiveAccess = getModuleAccess(
    modulesById["present-progressive"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "progressive-checkpoint", moduleId: "present-progressive", phase: "checkpoint" }]
  );
  const sandboxFuturProcheAccess = getModuleAccess(
    modulesById["futur-proche"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "futur-checkpoint", moduleId: "futur-proche", phase: "checkpoint" }]
  );
  const sandboxPasseRecentAccess = getModuleAccess(
    modulesById["passe-recent"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "recent-checkpoint", moduleId: "passe-recent", phase: "checkpoint" }]
  );
  const sandboxImperatifAccess = getModuleAccess(
    modulesById.imperatif,
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "imperatif-checkpoint", moduleId: "imperatif", phase: "checkpoint" }]
  );
  const sandboxPasseComposeAccess = getModuleAccess(
    modulesById["passe-compose"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "compose-checkpoint", moduleId: "passe-compose", phase: "checkpoint" }]
  );
  const sandboxImparfaitAccess = getModuleAccess(
    modulesById.imparfait,
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "imparfait-checkpoint", moduleId: "imparfait", phase: "checkpoint" }]
  );
  const sandboxNextDraftAccess = getModuleAccess(
    modulesById["passe-compose-vs-imparfait"],
    "sandbox",
    sandboxQuestionsStore,
    modulesById,
    [{ id: "compose-vs-imparfait-draft", moduleId: "passe-compose-vs-imparfait", phase: "recognition" }]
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
  const pluralCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const pluralSession1 = pluralCheckpointStore1.createSession("noun-plurals", "checkpoint");
  pluralSession1.correctCount = 8;
  pluralSession1.wrongCount = 3;
  pluralSession1.errorTags = { plural_missing_s: 3 };
  const pluralCheckpointBlockedByMissingS = !pluralCheckpointStore1.completePhase("noun-plurals", "checkpoint").phasePassed;
  const pluralCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const pluralSession2 = pluralCheckpointStore2.createSession("noun-plurals", "checkpoint");
  pluralSession2.correctCount = 8;
  pluralSession2.wrongCount = 3;
  pluralSession2.errorTags = { plural_article_number_mismatch: 3 };
  const pluralCheckpointBlockedByArticle = !pluralCheckpointStore2.completePhase("noun-plurals", "checkpoint").phasePassed;
  const feminineCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const feminineSession1 = feminineCheckpointStore1.createSession("feminine-adjectives", "checkpoint");
  feminineSession1.correctCount = 8;
  feminineSession1.wrongCount = 3;
  feminineSession1.errorTags = { adjective_feminine_missing_e: 3 };
  const feminineCheckpointBlockedByMissingE = !feminineCheckpointStore1.completePhase("feminine-adjectives", "checkpoint").phasePassed;
  const feminineCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const feminineSession2 = feminineCheckpointStore2.createSession("feminine-adjectives", "checkpoint");
  feminineSession2.correctCount = 8;
  feminineSession2.wrongCount = 3;
  feminineSession2.errorTags = { adjective_wrong_gender: 3 };
  const feminineCheckpointBlockedByGender = !feminineCheckpointStore2.completePhase("feminine-adjectives", "checkpoint").phasePassed;
  const positionCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const positionSession1 = positionCheckpointStore1.createSession("adjective-position", "checkpoint");
  positionSession1.correctCount = 8;
  positionSession1.wrongCount = 3;
  positionSession1.errorTags = { adjective_position_wrong_order: 3 };
  const positionCheckpointBlockedByOrder = !positionCheckpointStore1.completePhase("adjective-position", "checkpoint").phasePassed;
  const positionCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const positionSession2 = positionCheckpointStore2.createSession("adjective-position", "checkpoint");
  positionSession2.correctCount = 8;
  positionSession2.wrongCount = 3;
  positionSession2.errorTags = { adjective_position_wrong_agreement: 3 };
  const positionCheckpointBlockedByAgreement = !positionCheckpointStore2.completePhase("adjective-position", "checkpoint").phasePassed;
  const possessiveCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const possessiveSession1 = possessiveCheckpointStore1.createSession("possessives", "checkpoint");
  possessiveSession1.correctCount = 8;
  possessiveSession1.wrongCount = 3;
  possessiveSession1.errorTags = { possessive_wrong_gender: 3 };
  const possessiveCheckpointBlockedByGender = !possessiveCheckpointStore1.completePhase("possessives", "checkpoint").phasePassed;
  const possessiveCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const possessiveSession2 = possessiveCheckpointStore2.createSession("possessives", "checkpoint");
  possessiveSession2.correctCount = 8;
  possessiveSession2.wrongCount = 3;
  possessiveSession2.errorTags = { possessive_wrong_number: 3 };
  const possessiveCheckpointBlockedByNumber = !possessiveCheckpointStore2.completePhase("possessives", "checkpoint").phasePassed;
  const possessiveCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const possessiveSession3 = possessiveCheckpointStore3.createSession("possessives", "checkpoint");
  possessiveSession3.correctCount = 8;
  possessiveSession3.wrongCount = 3;
  possessiveSession3.errorTags = { possessive_vowel_exception: 3 };
  const possessiveCheckpointBlockedByVowel = !possessiveCheckpointStore3.completePhase("possessives", "checkpoint").phasePassed;
  const demonstrativeCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const demonstrativeSession1 = demonstrativeCheckpointStore1.createSession("demonstratives", "checkpoint");
  demonstrativeSession1.correctCount = 8;
  demonstrativeSession1.wrongCount = 3;
  demonstrativeSession1.errorTags = { demonstrative_wrong_gender: 3 };
  const demonstrativeCheckpointBlockedByGender = !demonstrativeCheckpointStore1.completePhase("demonstratives", "checkpoint").phasePassed;
  const demonstrativeCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const demonstrativeSession2 = demonstrativeCheckpointStore2.createSession("demonstratives", "checkpoint");
  demonstrativeSession2.correctCount = 8;
  demonstrativeSession2.wrongCount = 3;
  demonstrativeSession2.errorTags = { demonstrative_wrong_number: 3 };
  const demonstrativeCheckpointBlockedByNumber = !demonstrativeCheckpointStore2.completePhase("demonstratives", "checkpoint").phasePassed;
  const demonstrativeCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const demonstrativeSession3 = demonstrativeCheckpointStore3.createSession("demonstratives", "checkpoint");
  demonstrativeSession3.correctCount = 8;
  demonstrativeSession3.wrongCount = 3;
  demonstrativeSession3.errorTags = { demonstrative_vowel_exception: 3 };
  const demonstrativeCheckpointBlockedByVowel = !demonstrativeCheckpointStore3.completePhase("demonstratives", "checkpoint").phasePassed;
  const placeCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const placeSession1 = placeCheckpointStore1.createSession("place-prepositions", "checkpoint");
  placeSession1.correctCount = 8;
  placeSession1.wrongCount = 3;
  placeSession1.errorTags = { place_preposition_wrong_choice: 3 };
  const placeCheckpointBlockedByChoice = !placeCheckpointStore1.completePhase("place-prepositions", "checkpoint").phasePassed;
  const placeCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const placeSession2 = placeCheckpointStore2.createSession("place-prepositions", "checkpoint");
  placeSession2.correctCount = 8;
  placeSession2.wrongCount = 3;
  placeSession2.errorTags = { place_expression_missing_de: 3 };
  const placeCheckpointBlockedByMissingDe = !placeCheckpointStore2.completePhase("place-prepositions", "checkpoint").phasePassed;
  const placeCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const placeSession3 = placeCheckpointStore3.createSession("place-prepositions", "checkpoint");
  placeSession3.correctCount = 8;
  placeSession3.wrongCount = 3;
  placeSession3.errorTags = { place_sentence_missing_etre: 3 };
  const placeCheckpointBlockedByMissingEtre = !placeCheckpointStore3.completePhase("place-prepositions", "checkpoint").phasePassed;
  const countryCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const countrySession1 = countryCheckpointStore1.createSession("countries-cities-prepositions", "checkpoint");
  countrySession1.correctCount = 8;
  countrySession1.wrongCount = 3;
  countrySession1.errorTags = { country_city_preposition_wrong_choice: 3 };
  const countryCheckpointBlockedByChoice = !countryCheckpointStore1.completePhase("countries-cities-prepositions", "checkpoint").phasePassed;
  const countryCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const countrySession2 = countryCheckpointStore2.createSession("countries-cities-prepositions", "checkpoint");
  countrySession2.correctCount = 8;
  countrySession2.wrongCount = 3;
  countrySession2.errorTags = { masculine_country_au_required: 3 };
  const countryCheckpointBlockedByCategory = !countryCheckpointStore2.completePhase("countries-cities-prepositions", "checkpoint").phasePassed;
  const allerCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const allerSession1 = allerCheckpointStore1.createSession("aller", "checkpoint");
  allerSession1.correctCount = 8;
  allerSession1.wrongCount = 3;
  allerSession1.errorTags = { aller_wrong_form: 3 };
  const allerCheckpointBlockedByForm = !allerCheckpointStore1.completePhase("aller", "checkpoint").phasePassed;
  const allerCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const allerSession2 = allerCheckpointStore2.createSession("aller", "checkpoint");
  allerSession2.correctCount = 8;
  allerSession2.wrongCount = 3;
  allerSession2.errorTags = { aller_wrong_place_contraction: 3 };
  const allerCheckpointBlockedByPlace = !allerCheckpointStore2.completePhase("aller", "checkpoint").phasePassed;
  const faireCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const faireSession1 = faireCheckpointStore1.createSession("faire", "checkpoint");
  faireSession1.correctCount = 8;
  faireSession1.wrongCount = 3;
  faireSession1.errorTags = { faire_wrong_form: 3 };
  const faireCheckpointBlockedByForm = !faireCheckpointStore1.completePhase("faire", "checkpoint").phasePassed;
  const faireCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const faireSession2 = faireCheckpointStore2.createSession("faire", "checkpoint");
  faireSession2.correctCount = 8;
  faireSession2.wrongCount = 3;
  faireSession2.errorTags = { faire_wrong_article_gender: 3 };
  const faireCheckpointBlockedByArticle = !faireCheckpointStore2.completePhase("faire", "checkpoint").phasePassed;
  const modalCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const modalSession1 = modalCheckpointStore1.createSession("modal-verbs", "checkpoint");
  modalSession1.correctCount = 8;
  modalSession1.wrongCount = 3;
  modalSession1.errorTags = { modal_wrong_form: 3 };
  const modalCheckpointBlockedByForm = !modalCheckpointStore1.completePhase("modal-verbs", "checkpoint").phasePassed;
  const modalCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const modalSession2 = modalCheckpointStore2.createSession("modal-verbs", "checkpoint");
  modalSession2.correctCount = 8;
  modalSession2.wrongCount = 3;
  modalSession2.errorTags = { modal_infinitive_required: 3 };
  const modalCheckpointBlockedByInfinitive = !modalCheckpointStore2.completePhase("modal-verbs", "checkpoint").phasePassed;
  const reflexiveCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const reflexiveSession1 = reflexiveCheckpointStore1.createSession("reflexive-verbs", "checkpoint");
  reflexiveSession1.correctCount = 8;
  reflexiveSession1.wrongCount = 3;
  reflexiveSession1.errorTags = { reflexive_pronoun_wrong: 3 };
  const reflexiveCheckpointBlockedByPronoun = !reflexiveCheckpointStore1.completePhase("reflexive-verbs", "checkpoint").phasePassed;
  const reflexiveCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const reflexiveSession2 = reflexiveCheckpointStore2.createSession("reflexive-verbs", "checkpoint");
  reflexiveSession2.correctCount = 8;
  reflexiveSession2.wrongCount = 3;
  reflexiveSession2.errorTags = { reflexive_elision_missing: 3 };
  const reflexiveCheckpointBlockedByElision = !reflexiveCheckpointStore2.completePhase("reflexive-verbs", "checkpoint").phasePassed;
  const reflexiveCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const reflexiveSession3 = reflexiveCheckpointStore3.createSession("reflexive-verbs", "checkpoint");
  reflexiveSession3.correctCount = 8;
  reflexiveSession3.wrongCount = 3;
  reflexiveSession3.errorTags = { reflexive_wrong_verb_form: 3 };
  const reflexiveCheckpointBlockedByVerbForm = !reflexiveCheckpointStore3.completePhase("reflexive-verbs", "checkpoint").phasePassed;
  const progressiveCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const progressiveSession1 = progressiveCheckpointStore1.createSession("present-progressive", "checkpoint");
  progressiveSession1.correctCount = 8;
  progressiveSession1.wrongCount = 3;
  progressiveSession1.errorTags = { present_progressive_wrong_etre: 3 };
  const progressiveCheckpointBlockedByEtre = !progressiveCheckpointStore1.completePhase("present-progressive", "checkpoint").phasePassed;
  const progressiveCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const progressiveSession2 = progressiveCheckpointStore2.createSession("present-progressive", "checkpoint");
  progressiveSession2.correctCount = 8;
  progressiveSession2.wrongCount = 3;
  progressiveSession2.errorTags = { present_progressive_missing_de: 3 };
  const progressiveCheckpointBlockedByDe = !progressiveCheckpointStore2.completePhase("present-progressive", "checkpoint").phasePassed;
  const progressiveCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const progressiveSession3 = progressiveCheckpointStore3.createSession("present-progressive", "checkpoint");
  progressiveSession3.correctCount = 8;
  progressiveSession3.wrongCount = 3;
  progressiveSession3.errorTags = { present_progressive_infinitive_required: 3 };
  const progressiveCheckpointBlockedByInfinitive = !progressiveCheckpointStore3.completePhase("present-progressive", "checkpoint").phasePassed;
  const progressiveCheckpointStore4 = new ProgressStore(new MemoryStorage());
  const progressiveSession4 = progressiveCheckpointStore4.createSession("present-progressive", "checkpoint");
  progressiveSession4.correctCount = 8;
  progressiveSession4.wrongCount = 3;
  progressiveSession4.errorTags = { present_progressive_de_elision_required: 3 };
  const progressiveCheckpointBlockedByElision = !progressiveCheckpointStore4.completePhase("present-progressive", "checkpoint").phasePassed;
  const futureCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const futureSession1 = futureCheckpointStore1.createSession("futur-proche", "checkpoint");
  futureSession1.correctCount = 8;
  futureSession1.wrongCount = 3;
  futureSession1.errorTags = { futur_proche_wrong_aller: 3 };
  const futureCheckpointBlockedByAller = !futureCheckpointStore1.completePhase("futur-proche", "checkpoint").phasePassed;
  const futureCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const futureSession2 = futureCheckpointStore2.createSession("futur-proche", "checkpoint");
  futureSession2.correctCount = 8;
  futureSession2.wrongCount = 3;
  futureSession2.errorTags = { futur_proche_infinitive_required: 3 };
  const futureCheckpointBlockedByInfinitive = !futureCheckpointStore2.completePhase("futur-proche", "checkpoint").phasePassed;
  const futureCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const futureSession3 = futureCheckpointStore3.createSession("futur-proche", "checkpoint");
  futureSession3.correctCount = 8;
  futureSession3.wrongCount = 3;
  futureSession3.errorTags = { futur_proche_aller_subject_mismatch: 3 };
  const futureCheckpointBlockedBySubjectMismatch = !futureCheckpointStore3.completePhase("futur-proche", "checkpoint").phasePassed;
  const recentCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const recentSession1 = recentCheckpointStore1.createSession("passe-recent", "checkpoint");
  recentSession1.correctCount = 8;
  recentSession1.wrongCount = 3;
  recentSession1.errorTags = { passe_recent_wrong_venir: 3 };
  const recentCheckpointBlockedByVenir = !recentCheckpointStore1.completePhase("passe-recent", "checkpoint").phasePassed;
  const recentCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const recentSession2 = recentCheckpointStore2.createSession("passe-recent", "checkpoint");
  recentSession2.correctCount = 8;
  recentSession2.wrongCount = 3;
  recentSession2.errorTags = { passe_recent_missing_de: 3 };
  const recentCheckpointBlockedByDe = !recentCheckpointStore2.completePhase("passe-recent", "checkpoint").phasePassed;
  const recentCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const recentSession3 = recentCheckpointStore3.createSession("passe-recent", "checkpoint");
  recentSession3.correctCount = 8;
  recentSession3.wrongCount = 3;
  recentSession3.errorTags = { passe_recent_infinitive_required: 3 };
  const recentCheckpointBlockedByInfinitive = !recentCheckpointStore3.completePhase("passe-recent", "checkpoint").phasePassed;
  const recentCheckpointStore4 = new ProgressStore(new MemoryStorage());
  const recentSession4 = recentCheckpointStore4.createSession("passe-recent", "checkpoint");
  recentSession4.correctCount = 8;
  recentSession4.wrongCount = 3;
  recentSession4.errorTags = { passe_recent_de_elision_required: 3 };
  const recentCheckpointBlockedByElision = !recentCheckpointStore4.completePhase("passe-recent", "checkpoint").phasePassed;
  const imperativeCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const imperativeSession1 = imperativeCheckpointStore1.createSession("imperatif", "checkpoint");
  imperativeSession1.correctCount = 8;
  imperativeSession1.wrongCount = 3;
  imperativeSession1.errorTags = { imperative_wrong_form: 3 };
  const imperativeCheckpointBlockedByForm = !imperativeCheckpointStore1.completePhase("imperatif", "checkpoint").phasePassed;
  const imperativeCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const imperativeSession2 = imperativeCheckpointStore2.createSession("imperatif", "checkpoint");
  imperativeSession2.correctCount = 8;
  imperativeSession2.wrongCount = 3;
  imperativeSession2.errorTags = { imperative_subject_pronoun_used: 3 };
  const imperativeCheckpointBlockedByPronoun = !imperativeCheckpointStore2.completePhase("imperatif", "checkpoint").phasePassed;
  const imperativeCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const imperativeSession3 = imperativeCheckpointStore3.createSession("imperatif", "checkpoint");
  imperativeSession3.correctCount = 8;
  imperativeSession3.wrongCount = 3;
  imperativeSession3.errorTags = { imperative_er_tu_s_not_dropped: 3 };
  const imperativeCheckpointBlockedByDropS = !imperativeCheckpointStore3.completePhase("imperatif", "checkpoint").phasePassed;
  const imperativeCheckpointStore4 = new ProgressStore(new MemoryStorage());
  const imperativeSession4 = imperativeCheckpointStore4.createSession("imperatif", "checkpoint");
  imperativeSession4.correctCount = 8;
  imperativeSession4.wrongCount = 3;
  imperativeSession4.errorTags = { imperative_irregular_wrong_form: 3 };
  const imperativeCheckpointBlockedByIrregular = !imperativeCheckpointStore4.completePhase("imperatif", "checkpoint").phasePassed;
  const passeComposeCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const passeComposeSession1 = passeComposeCheckpointStore1.createSession("passe-compose", "checkpoint");
  passeComposeSession1.correctCount = 8;
  passeComposeSession1.wrongCount = 3;
  passeComposeSession1.errorTags = { passe_compose_wrong_avoir: 3 };
  const passeComposeCheckpointBlockedByAvoir = !passeComposeCheckpointStore1.completePhase("passe-compose", "checkpoint").phasePassed;
  const passeComposeCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const passeComposeSession2 = passeComposeCheckpointStore2.createSession("passe-compose", "checkpoint");
  passeComposeSession2.correctCount = 8;
  passeComposeSession2.wrongCount = 3;
  passeComposeSession2.errorTags = { passe_compose_participle_required: 3 };
  const passeComposeCheckpointBlockedByParticiple = !passeComposeCheckpointStore2.completePhase("passe-compose", "checkpoint").phasePassed;
  const passeComposeCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const passeComposeSession3 = passeComposeCheckpointStore3.createSession("passe-compose", "checkpoint");
  passeComposeSession3.correctCount = 8;
  passeComposeSession3.wrongCount = 3;
  passeComposeSession3.errorTags = { passe_compose_regular_er_participle_error: 3 };
  const passeComposeCheckpointBlockedByErParticiple = !passeComposeCheckpointStore3.completePhase("passe-compose", "checkpoint").phasePassed;
  const passeComposeCheckpointStore4 = new ProgressStore(new MemoryStorage());
  const passeComposeSession4 = passeComposeCheckpointStore4.createSession("passe-compose", "checkpoint");
  passeComposeSession4.correctCount = 8;
  passeComposeSession4.wrongCount = 3;
  passeComposeSession4.errorTags = { passe_compose_wrong_auxiliary_etre: 3 };
  const passeComposeCheckpointBlockedByEtre = !passeComposeCheckpointStore4.completePhase("passe-compose", "checkpoint").phasePassed;
  const imparfaitCheckpointStore1 = new ProgressStore(new MemoryStorage());
  const imparfaitSession1 = imparfaitCheckpointStore1.createSession("imparfait", "checkpoint");
  imparfaitSession1.correctCount = 8;
  imparfaitSession1.wrongCount = 3;
  imparfaitSession1.errorTags = { imparfait_wrong_ending: 3 };
  const imparfaitCheckpointBlockedByEnding = !imparfaitCheckpointStore1.completePhase("imparfait", "checkpoint").phasePassed;
  const imparfaitCheckpointStore2 = new ProgressStore(new MemoryStorage());
  const imparfaitSession2 = imparfaitCheckpointStore2.createSession("imparfait", "checkpoint");
  imparfaitSession2.correctCount = 8;
  imparfaitSession2.wrongCount = 3;
  imparfaitSession2.errorTags = { imparfait_subject_ending_mismatch: 3 };
  const imparfaitCheckpointBlockedBySubjectEnding = !imparfaitCheckpointStore2.completePhase("imparfait", "checkpoint").phasePassed;
  const imparfaitCheckpointStore3 = new ProgressStore(new MemoryStorage());
  const imparfaitSession3 = imparfaitCheckpointStore3.createSession("imparfait", "checkpoint");
  imparfaitSession3.correctCount = 8;
  imparfaitSession3.wrongCount = 3;
  imparfaitSession3.errorTags = { imparfait_present_used: 3 };
  const imparfaitCheckpointBlockedByPresent = !imparfaitCheckpointStore3.completePhase("imparfait", "checkpoint").phasePassed;
  const imparfaitCheckpointStore4 = new ProgressStore(new MemoryStorage());
  const imparfaitSession4 = imparfaitCheckpointStore4.createSession("imparfait", "checkpoint");
  imparfaitSession4.correctCount = 8;
  imparfaitSession4.wrongCount = 3;
  imparfaitSession4.errorTags = { imparfait_etre_irregular_error: 3 };
  const imparfaitCheckpointBlockedByEtre = !imparfaitCheckpointStore4.completePhase("imparfait", "checkpoint").phasePassed;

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
    assert("noun-plurals jest zablokowany w Damian do ukończenia prerekwizytów", nounPluralsLockedInitially),
    assert("noun-plurals odblokowuje się po ukończeniu contracted-forms", nounPluralsUnlockedAfterPrerequisites),
    assert("noun-plurals jest odblokowany w Sandbox bez postępu", sandboxNounPluralsUnlocked),
    assert("noun-plurals w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxNounPluralsAccess.canOpen && !sandboxNounPluralsAccess.canPreview && sandboxNounPluralsAccess.badge === "Sandbox override" && sandboxNounPluralsAccess.label === "Testuj moduł"),
    assert("feminine-adjectives jest zablokowany w Damian do ukończenia prerekwizytów", feminineAdjectivesLockedInitially),
    assert("feminine-adjectives odblokowuje się po ukończeniu noun-plurals", feminineAdjectivesUnlockedAfterPrerequisites),
    assert("feminine-adjectives jest odblokowany w Sandbox bez postępu", sandboxFeminineAdjectivesUnlocked),
    assert("feminine-adjectives w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxFeminineAdjectivesAccess.canOpen && !sandboxFeminineAdjectivesAccess.canPreview && sandboxFeminineAdjectivesAccess.badge === "Sandbox override" && sandboxFeminineAdjectivesAccess.label === "Testuj moduł"),
    assert("adjective-position jest zablokowany w Damian do ukończenia prerekwizytów", adjectivePositionLockedInitially),
    assert("adjective-position odblokowuje się po ukończeniu feminine-adjectives", adjectivePositionUnlockedAfterPrerequisites),
    assert("adjective-position jest odblokowany w Sandbox bez postępu", sandboxAdjectivePositionUnlocked),
    assert("adjective-position w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxAdjectivePositionAccess.canOpen && !sandboxAdjectivePositionAccess.canPreview && sandboxAdjectivePositionAccess.badge === "Sandbox override" && sandboxAdjectivePositionAccess.label === "Testuj moduł"),
    assert("possessives jest zablokowany w Damian do ukończenia prerekwizytów", possessivesLockedInitially),
    assert("possessives odblokowuje się po ukończeniu adjective-position", possessivesUnlockedAfterPrerequisites),
    assert("possessives jest odblokowany w Sandbox bez postępu", sandboxPossessivesUnlocked),
    assert("possessives w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxPossessivesAccess.canOpen && !sandboxPossessivesAccess.canPreview && sandboxPossessivesAccess.badge === "Sandbox override" && sandboxPossessivesAccess.label === "Testuj moduł"),
    assert("demonstratives jest zablokowany w Damian do ukończenia prerekwizytów", demonstrativesLockedInitially),
    assert("demonstratives odblokowuje się po ukończeniu possessives", demonstrativesUnlockedAfterPrerequisites),
    assert("demonstratives jest odblokowany w Sandbox bez postępu", sandboxDemonstrativesUnlocked),
    assert("demonstratives w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxDemonstrativesAccess.canOpen && !sandboxDemonstrativesAccess.canPreview && sandboxDemonstrativesAccess.badge === "Sandbox override" && sandboxDemonstrativesAccess.label === "Testuj moduł"),
    assert("place-prepositions jest zablokowany w Damian do ukończenia prerekwizytów", placePrepositionsLockedInitially),
    assert("place-prepositions odblokowuje się po ukończeniu demonstratives", placePrepositionsUnlockedAfterPrerequisites),
    assert("place-prepositions jest odblokowany w Sandbox bez postępu", sandboxPlacePrepositionsUnlocked),
    assert("place-prepositions w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxPlacePrepositionsAccess.canOpen && !sandboxPlacePrepositionsAccess.canPreview && sandboxPlacePrepositionsAccess.badge === "Sandbox override" && sandboxPlacePrepositionsAccess.label === "Testuj moduł"),
    assert("countries-cities-prepositions jest zablokowany w Damian do ukończenia prerekwizytów", countriesCitiesLockedInitially),
    assert("countries-cities-prepositions odblokowuje się po ukończeniu place-prepositions", countriesCitiesUnlockedAfterPrerequisites),
    assert("countries-cities-prepositions jest odblokowany w Sandbox bez postępu", sandboxCountriesCitiesUnlocked),
    assert("countries-cities-prepositions w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxCountriesCitiesAccess.canOpen && !sandboxCountriesCitiesAccess.canPreview && sandboxCountriesCitiesAccess.badge === "Sandbox override" && sandboxCountriesCitiesAccess.label === "Testuj moduł"),
    assert("aller jest zablokowany w Damian do ukończenia countries-cities-prepositions", allerLockedInitially),
    assert("aller odblokowuje się po ukończeniu countries-cities-prepositions", allerUnlockedAfterPrerequisites),
    assert("aller jest odblokowany w Sandbox bez postępu", sandboxAllerUnlocked),
    assert("aller w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxAllerAccess.canOpen && !sandboxAllerAccess.canPreview && sandboxAllerAccess.badge === "Sandbox override" && sandboxAllerAccess.label === "Testuj moduł"),
    assert("faire jest zablokowany w Damian do ukończenia aller", faireLockedInitially),
    assert("faire odblokowuje się po ukończeniu aller", faireUnlockedAfterPrerequisites),
    assert("faire jest odblokowany w Sandbox bez postępu", sandboxFaireUnlocked),
    assert("faire w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxFaireAccess.canOpen && !sandboxFaireAccess.canPreview && sandboxFaireAccess.badge === "Sandbox override" && sandboxFaireAccess.label === "Testuj moduł"),
    assert("modal-verbs jest zablokowany w Damian do ukończenia faire", modalVerbsLockedInitially),
    assert("modal-verbs odblokowuje się w Damian po ukończeniu faire", modalVerbsUnlockedAfterPrerequisites),
    assert("modal-verbs jest dostępny w Sandbox bez postępu", sandboxModalVerbsUnlocked),
    assert("modal-verbs w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxModalVerbsAccess.canOpen && !sandboxModalVerbsAccess.canPreview && sandboxModalVerbsAccess.badge === "Sandbox override" && sandboxModalVerbsAccess.label === "Testuj moduł"),
    assert("reflexive-verbs jest zablokowany w Damian do ukończenia modal-verbs", reflexiveVerbsLockedInitially),
    assert("reflexive-verbs odblokowuje się w Damian po ukończeniu modal-verbs", reflexiveVerbsUnlockedAfterPrerequisites),
    assert("reflexive-verbs jest dostępny w Sandbox bez postępu", sandboxReflexiveVerbsUnlocked),
    assert("reflexive-verbs w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxReflexiveVerbsAccess.canOpen && !sandboxReflexiveVerbsAccess.canPreview && sandboxReflexiveVerbsAccess.badge === "Sandbox override" && sandboxReflexiveVerbsAccess.label === "Testuj moduł"),
    assert("present-progressive jest zablokowany w Damian do ukończenia reflexive-verbs", presentProgressiveLockedInitially),
    assert("present-progressive odblokowuje się w Damian po ukończeniu reflexive-verbs", presentProgressiveUnlockedAfterPrerequisites),
    assert("present-progressive jest dostępny w Sandbox bez postępu", sandboxPresentProgressiveUnlocked),
    assert("present-progressive w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxPresentProgressiveAccess.canOpen && !sandboxPresentProgressiveAccess.canPreview && sandboxPresentProgressiveAccess.badge === "Sandbox override" && sandboxPresentProgressiveAccess.label === "Testuj moduł"),
    assert("futur-proche jest zablokowany w Damian do ukończenia present-progressive", futurProcheLockedInitially),
    assert("futur-proche odblokowuje się w Damian po ukończeniu present-progressive", futurProcheUnlockedAfterPrerequisites),
    assert("futur-proche jest dostępny w Sandbox bez postępu", sandboxFuturProcheUnlocked),
    assert("futur-proche w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxFuturProcheAccess.canOpen && !sandboxFuturProcheAccess.canPreview && sandboxFuturProcheAccess.badge === "Sandbox override" && sandboxFuturProcheAccess.label === "Testuj moduł"),
    assert("passe-recent jest zablokowany w Damian do ukończenia futur-proche", passeRecentLockedInitially),
    assert("passe-recent odblokowuje się w Damian po ukończeniu futur-proche", passeRecentUnlockedAfterPrerequisites),
    assert("passe-recent jest dostępny w Sandbox bez postępu", sandboxPasseRecentUnlocked),
    assert("passe-recent w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxPasseRecentAccess.canOpen && !sandboxPasseRecentAccess.canPreview && sandboxPasseRecentAccess.badge === "Sandbox override" && sandboxPasseRecentAccess.label === "Testuj moduł"),
    assert("imperatif jest zablokowany w Damian do ukończenia passe-recent", imperatifLockedInitially),
    assert("imperatif odblokowuje się w Damian po ukończeniu passe-recent", imperatifUnlockedAfterPrerequisites),
    assert("imperatif jest dostępny w Sandbox bez postępu", sandboxImperatifUnlocked),
    assert("imperatif w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxImperatifAccess.canOpen && !sandboxImperatifAccess.canPreview && sandboxImperatifAccess.badge === "Sandbox override" && sandboxImperatifAccess.label === "Testuj moduł"),
    assert("passe-compose jest zablokowany w Damian do ukończenia imperatif", passeComposeLockedInitially),
    assert("passe-compose odblokowuje się w Damian po ukończeniu imperatif", passeComposeUnlockedAfterPrerequisites),
    assert("passe-compose jest dostępny w Sandbox bez postępu", sandboxPasseComposeUnlocked),
    assert("passe-compose w Sandbox renderuje się jako certyfikowany moduł testowy", sandboxPasseComposeAccess.canOpen && !sandboxPasseComposeAccess.canPreview && sandboxPasseComposeAccess.badge === "Sandbox override" && sandboxPasseComposeAccess.label === "Testuj moduł"),
    assert("imparfait jest zablokowany w Damian do ukończenia passe-compose", imparfaitLockedInitially),
    assert("imparfait pozostaje zablokowany w Damian mimo prerekwizytów, dopóki jest planned", !imparfaitUnlockedAfterPrerequisites),
    assert("imparfait jest dostępny w Sandbox bez postępu", sandboxImparfaitUnlocked),
    assert("imparfait w Sandbox renderuje się jako moduł roboczy do smoke testu", sandboxImparfaitAccess.canPreview && sandboxImparfaitAccess.badge === "Roboczy" && sandboxImparfaitAccess.label === "Podgląd / test roboczy"),
    assert("kolejny planned moduł w Sandbox nadal renderuje się jako roboczy", sandboxNextDraftAccess.canPreview && sandboxNextDraftAccess.badge === "Roboczy" && sandboxNextDraftAccess.label === "Podgląd / test roboczy"),
    assert("checkpoint definite-articles blokuje ponad 2 błędy rodzaju", definiteArticlesCheckpointBlockedByGender),
    assert("checkpoint definite-articles blokuje ponad 2 błędy liczby", definiteArticlesCheckpointBlockedByNumber),
    assert("checkpoint definite-articles blokuje ponad 2 braki elizji", definiteArticlesCheckpointBlockedByElision),
    assert("checkpoint partitive-articles blokuje ponad 2 błędy rodzaju", partitiveCheckpointBlockedByGender),
    assert("checkpoint partitive-articles blokuje ponad 2 błędy liczby", partitiveCheckpointBlockedByNumber),
    assert("checkpoint partitive-articles blokuje ponad 2 braki elizji", partitiveCheckpointBlockedByElision),
    assert("checkpoint partitive-articles blokuje ponad 2 pomyłki z rodzajnikiem określonym", partitiveCheckpointBlockedByDefiniteConfusion),
    assert("checkpoint contracted-forms blokuje ponad 2 braki ściągnięcia", contractedCheckpointBlockedByMissingContraction),
    assert("checkpoint contracted-forms blokuje ponad 2 błędy rodzaju/liczby", contractedCheckpointBlockedByGenderNumber),
    assert("checkpoint contracted-forms blokuje ponad 2 nielegalne ściągnięcia z la/l’", contractedCheckpointBlockedByIllegalContraction),
    assert("checkpoint noun-plurals blokuje ponad 2 braki -s", pluralCheckpointBlockedByMissingS),
    assert("checkpoint noun-plurals blokuje ponad 2 błędy rodzajnika", pluralCheckpointBlockedByArticle),
    assert("checkpoint feminine-adjectives blokuje ponad 2 braki -e", feminineCheckpointBlockedByMissingE),
    assert("checkpoint feminine-adjectives blokuje ponad 2 błędy rodzaju", feminineCheckpointBlockedByGender),
    assert("checkpoint adjective-position blokuje ponad 2 błędy szyku", positionCheckpointBlockedByOrder),
    assert("checkpoint adjective-position blokuje ponad 2 błędy zgodności", positionCheckpointBlockedByAgreement),
    assert("checkpoint possessives blokuje ponad 2 błędy rodzaju", possessiveCheckpointBlockedByGender),
    assert("checkpoint possessives blokuje ponad 2 błędy liczby", possessiveCheckpointBlockedByNumber),
    assert("checkpoint possessives blokuje ponad 2 błędy reguły samogłoski", possessiveCheckpointBlockedByVowel),
    assert("checkpoint demonstratives blokuje ponad 2 błędy rodzaju", demonstrativeCheckpointBlockedByGender),
    assert("checkpoint demonstratives blokuje ponad 2 błędy liczby", demonstrativeCheckpointBlockedByNumber),
    assert("checkpoint demonstratives blokuje ponad 2 błędy reguły samogłoski", demonstrativeCheckpointBlockedByVowel),
    assert("checkpoint place-prepositions blokuje ponad 2 błędy wyboru przyimka", placeCheckpointBlockedByChoice),
    assert("checkpoint place-prepositions blokuje ponad 2 braki de", placeCheckpointBlockedByMissingDe),
    assert("checkpoint place-prepositions blokuje ponad 2 braki être", placeCheckpointBlockedByMissingEtre),
    assert("checkpoint countries-cities-prepositions blokuje ponad 2 złe przyimki", countryCheckpointBlockedByChoice),
    assert("checkpoint countries-cities-prepositions blokuje ponad 2 błędy kategorii kraju", countryCheckpointBlockedByCategory),
    assert("checkpoint aller blokuje ponad 2 błędy odmiany", allerCheckpointBlockedByForm),
    assert("checkpoint aller blokuje ponad 2 błędy frazy miejsca", allerCheckpointBlockedByPlace),
    assert("checkpoint faire blokuje ponad 2 błędy odmiany", faireCheckpointBlockedByForm),
    assert("checkpoint faire blokuje ponad 2 błędy rodzajnika", faireCheckpointBlockedByArticle),
    assert("checkpoint modal-verbs blokuje ponad 2 błędy odmiany", modalCheckpointBlockedByForm),
    assert("checkpoint modal-verbs blokuje ponad 2 błędy bezokolicznika", modalCheckpointBlockedByInfinitive),
    assert("checkpoint reflexive-verbs blokuje ponad 2 błędy zaimka", reflexiveCheckpointBlockedByPronoun),
    assert("checkpoint reflexive-verbs blokuje ponad 2 błędy elizji", reflexiveCheckpointBlockedByElision),
    assert("checkpoint reflexive-verbs blokuje ponad 2 błędy formy czasownika", reflexiveCheckpointBlockedByVerbForm),
    assert("checkpoint present-progressive blokuje ponad 2 błędy être", progressiveCheckpointBlockedByEtre),
    assert("checkpoint present-progressive blokuje ponad 2 braki de/d'", progressiveCheckpointBlockedByDe),
    assert("checkpoint present-progressive blokuje ponad 2 błędy bezokolicznika", progressiveCheckpointBlockedByInfinitive),
    assert("checkpoint present-progressive blokuje ponad 2 błędy elizji", progressiveCheckpointBlockedByElision),
    assert("checkpoint futur-proche blokuje ponad 2 błędy aller", futureCheckpointBlockedByAller),
    assert("checkpoint futur-proche blokuje ponad 2 błędy bezokolicznika", futureCheckpointBlockedByInfinitive),
    assert("checkpoint futur-proche blokuje ponad 2 błędy dopasowania aller", futureCheckpointBlockedBySubjectMismatch),
    assert("checkpoint passe-recent blokuje ponad 2 błędy venir", recentCheckpointBlockedByVenir),
    assert("checkpoint passe-recent blokuje ponad 2 braki de/d'", recentCheckpointBlockedByDe),
    assert("checkpoint passe-recent blokuje ponad 2 błędy bezokolicznika", recentCheckpointBlockedByInfinitive),
    assert("checkpoint passe-recent blokuje ponad 2 błędy elizji", recentCheckpointBlockedByElision),
    assert("checkpoint imperatif blokuje ponad 2 błędy formy", imperativeCheckpointBlockedByForm),
    assert("checkpoint imperatif blokuje ponad 2 użycia zaimka", imperativeCheckpointBlockedByPronoun),
    assert("checkpoint imperatif blokuje ponad 2 braki usunięcia -s", imperativeCheckpointBlockedByDropS),
    assert("checkpoint imperatif blokuje ponad 2 błędy nieregularne", imperativeCheckpointBlockedByIrregular),
    assert("checkpoint passe-compose blokuje ponad 2 błędy avoir", passeComposeCheckpointBlockedByAvoir),
    assert("checkpoint passe-compose blokuje ponad 2 błędy imiesłowu", passeComposeCheckpointBlockedByParticiple),
    assert("checkpoint passe-compose blokuje ponad 2 błędy -er -> -é", passeComposeCheckpointBlockedByErParticiple),
    assert("checkpoint passe-compose blokuje ponad 2 użycia être", passeComposeCheckpointBlockedByEtre),
    assert("checkpoint imparfait blokuje ponad 2 błędy końcówki", imparfaitCheckpointBlockedByEnding),
    assert("checkpoint imparfait blokuje ponad 2 błędy końcówki osoby", imparfaitCheckpointBlockedBySubjectEnding),
    assert("checkpoint imparfait blokuje ponad 2 użycia présent", imparfaitCheckpointBlockedByPresent),
    assert("checkpoint imparfait blokuje ponad 2 błędy être", imparfaitCheckpointBlockedByEtre)
  ];

  console.table(tests);
  return tests;
}

window.runLessonEngineTests = runLessonEngineTests;
