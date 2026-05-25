import { selectNextExercise } from "./learningEngine.js";
import { getModuleAccess } from "./moduleAccess.js";

export class LessonEngine {
  constructor(grammarDatabase, progressStore) {
    this.database = grammarDatabase;
    this.progressStore = progressStore;
  }

  getActiveModule() {
    const module = this.database.modules[this.progressStore.getCurrentModuleId()];
    const access = module && getModuleAccess(
      module,
      this.progressStore.getActiveProfileId(),
      this.progressStore,
      this.database.modules,
      this.database.exercisesByModule[module.id] || []
    );
    if (module && access.canOpen) {
      return module;
    }
    this.progressStore.setCurrentModule("subject-pronouns");
    return this.database.modules["subject-pronouns"];
  }

  getCurrentPhase(moduleId = this.getActiveModule().id) {
    return this.progressStore.syncPhaseToFirstIncomplete(moduleId);
  }

  getFirstIncompletePhase(moduleId = this.getActiveModule().id) {
    return this.progressStore.getFirstIncompletePhase(moduleId);
  }

  getAvailableExercises(moduleId = this.getActiveModule().id, phase = this.getCurrentPhase(moduleId)) {
    const module = this.database.modules[moduleId];
    const knownRules = new Set(module.rules.map((rule) => rule.id));
    return (this.database.exercisesByModule[moduleId] || [])
      .filter((exercise) => exercise.phase === phase)
      .filter((exercise) => (exercise.requires || []).every((ruleId) => knownRules.has(ruleId)));
  }

  getNextExerciseForCurrentPhase(moduleId = this.getActiveModule().id, phase = this.getCurrentPhase(moduleId)) {
    if (phase === "learn" || phase === "summary") return null;

    const session = this.progressStore.ensureSession(moduleId, phase);
    const completed = new Set(session.completedExerciseIds || []);
    const available = this.getAvailableExercises(moduleId, phase)
      .filter((exercise) => !completed.has(exercise.id));
    const nextExercise = selectNextExercise(moduleId, session, this.progressStore, available);

    this.progressStore.setCurrentExercise(nextExercise?.id || null);
    return nextExercise;
  }

  getCurrentExercise() {
    const moduleId = this.getActiveModule().id;
    const phase = this.getCurrentPhase(moduleId);
    const session = this.progressStore.ensureSession(moduleId, phase);
    const currentExercise = (this.database.exercisesByModule[moduleId] || [])
      .find((exercise) => exercise.id === session.currentExerciseId);
    return currentExercise || this.getNextExerciseForCurrentPhase(moduleId, phase);
  }

  completeCurrentExercise(exerciseId, validationResult) {
    return this.progressStore.completeCurrentExercise(exerciseId, validationResult);
  }

  completePhase(moduleId = this.getActiveModule().id, phase = this.getCurrentPhase(moduleId)) {
    return this.progressStore.completePhase(moduleId, phase);
  }

  startExercises() {
    const module = this.getActiveModule();
    this.progressStore.markLessonCompleted(module.id);
    this.progressStore.setPhase(module.id, "recognition");
    this.progressStore.createSession(module.id, "recognition");
  }

  advanceToNextPhase(moduleId = this.getActiveModule().id) {
    const nextPhase = this.progressStore.getFirstIncompletePhase(moduleId);

    this.progressStore.setPhase(moduleId, nextPhase);
    if (nextPhase !== "summary") {
      this.progressStore.createSession(moduleId, nextPhase);
    } else {
      const module = this.database.modules[moduleId];
      this.progressStore.completeDailySession(moduleId, module.titlePl);
    }
    return nextPhase;
  }

  advancePhase(moduleId = this.getActiveModule().id) {
    return this.advanceToNextPhase(moduleId);
  }

  isFinalPhase() {
    return this.getCurrentPhase() === "checkpoint";
  }
}
