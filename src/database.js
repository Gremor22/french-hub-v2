const GRAMMAR_FILES = [
  "subject-pronouns.json",
  "etre.json",
  "avoir-present.json",
  "er-verbs-present.json",
  "simple-sentence.json",
  "negation-ne-pas.json",
  "simple-questions.json",
  "indefinite-articles.json",
  "definite-articles.json",
  "partitive-articles.json",
  "contracted-forms.json",
  "noun-plurals.json",
  "feminine-adjectives.json",
  "adjective-position.json",
  "possessives.json",
  "demonstratives.json",
  "place-prepositions.json",
  "countries-cities-prepositions.json",
  "aller.json",
  "faire.json",
  "modal-verbs.json",
  "reflexive-verbs.json",
  "present-progressive.json",
  "futur-proche.json",
  "passe-recent.json",
  "imperatif.json",
  "passe-compose.json",
  "imparfait.json",
  "passe-compose-vs-imparfait.json",
  "futur-simple.json",
  "conditionnel-present.json",
  "cod-pronouns.json",
  "coi-pronouns.json",
  "en-y.json",
  "relative-pronouns.json",
  "basic-conditionals.json",
  "plus-que-parfait.json",
  "futur-anterieur.json",
  "conditionnel-passe.json",
  "subjonctif-present.json",
  "subjonctif-passe.json",
  "passive-voice.json",
  "reported-speech.json",
  "gerondif-participe.json",
  "infinitif-passe.json",
  "cause-result-purpose.json"
];

const EXERCISE_FILES = [
  "subject-pronouns.exercises.json",
  "etre.exercises.json",
  "avoir-present.exercises.json",
  "er_verbs.exercises.json",
  "simple_sentences.exercises.json",
  "negation.exercises.json",
  "questions.exercises.json",
  "indefinite_articles.exercises.json",
  "definite_articles.exercises.json",
  "partitive_articles.exercises.json",
  "contracted_forms.exercises.json",
  "noun_plurals.exercises.json",
  "feminine_adjectives.exercises.json",
  "adjective_position.exercises.json",
  "possessives.exercises.json",
  "demonstratives.exercises.json",
  "place_prepositions.exercises.json",
  "countries_cities_prepositions.exercises.json",
  "aller.exercises.json",
  "faire.exercises.json",
  "modal_verbs.exercises.json",
  "reflexive_verbs.exercises.json",
  "present_progressive.exercises.json",
  "futur_proche.exercises.json",
  "passe_recent.exercises.json",
  "imperatif.exercises.json",
  "passe_compose.exercises.json",
  "imparfait.exercises.json",
  "passe_compose_vs_imparfait.exercises.json",
  "futur_simple.exercises.json",
  "conditionnel_present.exercises.json",
  "cod_pronouns.exercises.json",
  "coi_pronouns.exercises.json",
  "en_y.exercises.json",
  "relative_pronouns.exercises.json",
  "basic_conditionals.exercises.json",
  "plus_que_parfait.exercises.json",
  "futur_anterieur.exercises.json",
  "conditionnel_passe.exercises.json",
  "subjonctif_present.exercises.json",
  "subjonctif_passe.exercises.json",
  "passive_voice.exercises.json",
  "reported_speech.exercises.json",
  "gerondif_participe.exercises.json",
  "infinitif_passe.exercises.json",
  "cause_result_purpose.exercises.json"
];




const GRAMMAR_SOURCE_FILES = {
  francais_interactif: "francais_interactif_grammar.json"
};

// Modules outside this set are reference-ready, but not yet safe for the
// learner flow: they still need checkpoint coverage and validator review.
const VALIDATOR_READY_ACTIVE_MODULES = new Set(["subject-pronouns", "etre", "avoir", "simple-sentence", "er-verbs-present", "negation-ne-pas", "simple-questions", "indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms", "noun-plurals", "feminine-adjectives", "adjective-position", "possessives", "demonstratives", "place-prepositions", "countries-cities-prepositions", "aller", "faire", "modal-verbs", "reflexive-verbs", "present-progressive", "futur-proche", "passe-recent", "imperatif", "passe-compose"]);

const ROADMAP_SECTIONS = [
  {
    title: "A0 Fundamentals",
    modules: [
      ["subject-pronouns", "Zaimki osobowe w funkcji podmiotu", "Kto wykonuje czynność w zdaniu."],
      ["etre", "Être — być", "Podstawowa odmiana czasownika być."],
      ["avoir", "Avoir — mieć", "Podstawowa odmiana czasownika mieć."],
      ["simple-sentence", "Zdanie proste: osoba + czasownik + dopełnienie", "Budowanie prostych zdań oznajmujących."],
      ["er-verbs-present", "Czasowniki -er w présent", "Regularna odmiana podstawowych czasowników."],
      ["negation-ne-pas", "Negacja ne...pas", "Mówienie, że czegoś nie robimy albo czegoś nie ma."],
      ["simple-questions", "Pytania proste", "Najprostsze pytania w codziennej komunikacji."]
    ]
  },
  {
    title: "A1 Core Grammar",
    modules: [
      ["indefinite-articles", "Rodzajniki nieokreślone", "un, une, des."],
      ["definite-articles", "Rodzajniki określone", "le, la, les."],
      ["partitive-articles", "Rodzajniki cząstkowe", "du, de la, des."],
      ["contracted-forms", "Formy ściągnięte au / aux / du / des", "Łączenie przyimków z rodzajnikami."],
      ["noun-plurals", "Liczba mnoga rzeczowników", "Podstawowe formy liczby mnogiej."],
      ["feminine-adjectives", "Rodzaj żeński przymiotników", "Dopasowanie przymiotnika do rodzaju."],
      ["adjective-position", "Miejsce przymiotnika", "Przymiotniki przed i po rzeczowniku."],
      ["possessives", "Zaimki dzierżawcze", "mon, ma, mes i podobne formy."],
      ["demonstratives", "Zaimki wskazujące", "ce, cette, ces."],
      ["place-prepositions", "Przyimki miejsca", "Mówienie gdzie coś jest."],
      ["countries-cities-prepositions", "Przyimki przed krajami i miastami", "à, en, au, aux przed nazwami miejsc."]
    ]
  },
  {
    title: "A1 Verbs and Sentence Building",
    modules: [
      ["aller", "Aller", "Nieregularny czasownik iść/jechać w présent."],
      ["faire", "Faire", "Czasownik robić i podstawowe wyrażenia."],
      ["modal-verbs", "Pouvoir / vouloir / devoir", "Mogę, chcę lub muszę coś zrobić."],
      ["reflexive-verbs", "Czasowniki zwrotne", "se lever, s'appeler i podobne."],
      ["present-progressive", "Présent progressif", "être en train de."],
      ["futur-proche", "Futur proche", "aller + infinitif."],
      ["passe-recent", "Passé récent", "venir de + infinitif."],
      ["imperatif", "Impératif", "Polecenia i prośby."]
    ]
  },
  {
    title: "A2 Expansion",
    modules: [
      ["passe-compose", "Passé composé", "Podstawowy czas przeszły."],
      ["imparfait", "Imparfait", "Opisy i tło w przeszłości."],
      ["passe-compose-vs-imparfait", "Passé composé vs imparfait", "Różnica między wydarzeniem a tłem."],
      ["futur-simple", "Futur simple", "Przyszłość prosta."],
      ["conditionnel-present", "Conditionnel présent", "Uprzejmość i tryb warunkowy."],
      ["cod-pronouns", "Zaimki COD", "le, la, les jako dopełnienie bliższe."],
      ["coi-pronouns", "Zaimki COI", "lui, leur jako dopełnienie dalsze."],
      ["en-y", "En / y", "Zaimki zastępujące wyrażenia z de i à."],
      ["relative-pronouns", "Zaimki względne qui / que / où / dont", "Łączenie zdań."],
      ["basic-conditionals", "Zdania warunkowe podstawowe", "Jeśli..., to..."]
    ]
  },
  {
    title: "B1 Later",
    modules: [
      ["plus-que-parfait", "Plus-que-parfait", "Czas zaprzeszły."],
      ["futur-anterieur", "Futur antérieur", "Przyszłość uprzednia."],
      ["conditionnel-passe", "Conditionnel passé", "Warunkowość w przeszłości."],
      ["subjonctif-present", "Subjonctif présent", "Tryb łączący podstawowy."],
      ["subjonctif-passe", "Subjonctif passé", "Tryb łączący w przeszłości."],
      ["passive-voice", "Strona bierna", "Kiedy podmiot odbiera czynność."],
      ["reported-speech", "Mowa zależna", "Relacjonowanie cudzych słów."],
      ["gerondif-participe", "Gérondif / participe présent", "Formy imiesłowowe."],
      ["infinitif-passe", "Infinitif passé", "Bezokolicznik przeszły."],
      ["cause-result-purpose", "Wyrażenia przyczyny / skutku / celu / opozycji / przyzwolenia", "Łączenie myśli w dłuższej wypowiedzi."]
    ]
  }
];

function plannedModule([id, titlePl, shortDescription], sectionIndex, itemIndex) {
  return {
    id,
    titlePl,
    titleFr: "",
    title: titlePl,
    shortDescription,
    descriptionPl: shortDescription,
    level: ROADMAP_SECTIONS[sectionIndex].title.split(" ")[0],
    status: "planned",
    prerequisites: [],
    order: sectionIndex * 100 + itemIndex + 1,
    lessonSteps: [],
    exerciseFlow: ["lesson", "recognition", "guided", "production", "checkpoint", "summary"],
    masteryCriteria: {
      requiredCorrectRate: 0.85,
      priorityWeakTagThreshold: 3
    },
    lesson: { sections: [], examples: [], warnings: [] },
    learningGoals: [],
    rules: []
  };
}

function ensureModuleMetadata(module) {
  const declaredStatus = module.status || "active";
  const status = declaredStatus === "active" && !VALIDATOR_READY_ACTIVE_MODULES.has(module.id)
    ? "planned"
    : declaredStatus;
  return {
    ...module,
    title: module.titlePl,
    shortDescription: module.shortDescription || module.descriptionPl,
    declaredStatus,
    status,
    prerequisites: module.prerequisites || [],
    lessonSteps: module.lessonSteps || ["lesson"],
    exerciseFlow: module.exerciseFlow || ["lesson", "recognition", "guided", "production", "checkpoint", "summary"],
    masteryCriteria: module.masteryCriteria || {
      requiredCorrectRate: module.mastery?.requiredCorrectRate || 0.85,
      priorityWeakTagThreshold: 3
    }
  };
}

async function fetchJson(path) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Nie udało się wczytać ${path}`);
  }
  return response.json();
}

export async function loadGrammarSource(sourceId) {
  const file = GRAMMAR_SOURCE_FILES[sourceId];
  if (!file) throw new Error(`Nieznane źródło gramatyki: ${sourceId}`);
  const rawSource = await fetchJson(`./data/${file}`);
  const { normalizeGrammarSource } = await import("./lexicalSupport.js");
  return normalizeGrammarSource(rawSource, sourceId);
}

export async function loadGrammarDatabase() {
  const grammarModules = await Promise.all(
    GRAMMAR_FILES.map((file) => fetchJson(`./data/grammar/${file}`))
  );
  const exerciseGroups = await Promise.all(
    EXERCISE_FILES.map((file) => fetchJson(`./data/exercises/${file}`))
  );
  const lexicon = await fetchJson("./data/lexicon.json");
  const grammarSources = {
    francais_interactif: await loadGrammarSource("francais_interactif")
  };

  const activeModules = grammarModules.map(ensureModuleMetadata);
  const modules = Object.fromEntries(activeModules.map((module) => [module.id, module]));
  ROADMAP_SECTIONS.forEach((section, sectionIndex) => {
    section.modules.forEach((item, itemIndex) => {
      const id = item[0];
      if (!modules[id]) modules[id] = plannedModule(item, sectionIndex, itemIndex);
    });
  });
  const exercises = exerciseGroups.flat();
  const exercisesByModule = exercises.reduce((index, exercise) => {
    index[exercise.moduleId] = index[exercise.moduleId] || [];
    index[exercise.moduleId].push(exercise);
    return index;
  }, {});

  const roadmapSections = ROADMAP_SECTIONS.map((section) => ({
    title: section.title,
    modules: section.modules.map(([id]) => modules[id])
  }));

  return {
    modules,
    moduleList: Object.values(modules).sort((a, b) => a.order - b.order),
    roadmapSections,
    lexicon,
    grammarSources,
    exercises,
    exercisesByModule
  };
}

export function getModuleRule(grammarDatabase, moduleId, ruleId) {
  const module = grammarDatabase.modules[moduleId];
  return module?.rules?.find((rule) => rule.id === ruleId) ?? null;
}
