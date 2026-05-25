function hasLessonData(module) {
  return Boolean(
    module?.lesson?.sections?.length ||
    module?.lesson?.examples?.length ||
    module?.learningGoals?.length
  );
}

export function getModuleReadiness(module, exercises = []) {
  const phases = new Set((exercises || []).map((exercise) => exercise.phase));
  const hasLesson = hasLessonData(module);
  const hasExercises = (exercises || []).length > 0;
  return {
    hasLesson,
    hasExercises,
    hasUsableData: hasLesson || hasExercises,
    hasCheckpoint: phases.has("checkpoint"),
    phases
  };
}

export function getModuleAccess(module, profileId, progressStore, modulesById = {}, exercises = []) {
  const readiness = getModuleReadiness(module, exercises);
  const isSandbox = profileId === "sandbox";
  const isPlanned = module?.status === "planned";

  if (isSandbox) {
    if (!readiness.hasUsableData) {
      return {
        canLearnReal: false,
        canTestSandbox: false,
        canPreview: false,
        canOpen: false,
        reason: "Brak danych do testu",
        label: "Brak danych",
        badge: "Roboczy",
        warning: "",
        readiness
      };
    }
    return {
      canLearnReal: false,
      canTestSandbox: true,
      canPreview: isPlanned,
      canOpen: true,
      reason: "",
      label: isPlanned ? "Podgląd / test roboczy" : "Testuj moduł",
      badge: isPlanned ? "Roboczy" : "Sandbox override",
      warning: isPlanned
        ? "Moduł roboczy. Może mieć braki w walidacji, checkpointach lub metadanych."
        : "",
      readiness
    };
  }

  if (isPlanned) {
    return {
      canLearnReal: false,
      canTestSandbox: false,
      canPreview: false,
      canOpen: false,
      reason: "Ten moduł jest zaplanowany, ale nie ma jeszcze certyfikowanej ścieżki nauki.",
      label: "Wkrótce",
      badge: "zaplanowane",
      warning: "",
      readiness
    };
  }

  const prerequisitesComplete = progressStore.isModuleUnlocked(module, modulesById);
  return {
    canLearnReal: prerequisitesComplete,
    canTestSandbox: false,
    canPreview: false,
    canOpen: prerequisitesComplete,
    reason: prerequisitesComplete ? "" : lockedPrerequisiteReason(module, modulesById),
    label: prerequisitesComplete ? "Rozpocznij" : "Zablokowane",
    badge: "",
    warning: "",
    readiness
  };
}

function lockedPrerequisiteReason(module, modulesById) {
  const missing = (module.prerequisites || [])
    .map((moduleId) => modulesById[moduleId]?.titlePl)
    .filter(Boolean);
  return missing.length ? `Najpierw ukończ: ${missing.join(", ")}` : "Moduł jest zablokowany.";
}
