import { validateFrenchResponse } from "../src/validator.js";
import { ProgressStore } from "../src/progressStore.js";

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

  removeItem(key) {
    this.data.delete(key);
  }
}

const baseExercise = {
  id: "subject-pronouns-001",
  moduleId: "subject-pronouns",
  phase: "recognition",
  type: "short_answer",
  expectedAnswer: "ja",
  acceptedAnswers: ["ja"],
  feedbackCorrectPl: "Dobrze. je = ja.",
  feedbackWrongPl: "Nie. je znaczy ja.",
  errorTags: ["subject-pronouns"]
};

const grammarDatabase = {
  lexicon: [
    {
      id: "student-etudiant",
      pl: ["student", "studentem"],
      fr: "étudiant",
      frFeminine: "étudiante"
    }
  ],
  modules: {
    "subject-pronouns": {
      rules: [
        { id: "subject-pronouns", titlePl: "Zaimki osobowe", explanationPl: "Podstawowe zaimki." },
        { id: "je-elision", titlePl: "Elizja je", explanationPl: "Je skraca się do j'." }
      ]
    }
  }
};

function assert(name, condition, details = "") {
  return { name, pass: Boolean(condition), details };
}

export function runValidatorTests() {
  const progressStore = new ProgressStore(new MemoryStorage());

  const tests = [
    assert(
      '"ja" jako odpowiedź na je => correct',
      validateFrenchResponse(baseExercise, "ja", grammarDatabase, progressStore).status === "correct"
    ),
    assert(
      '"Ja" jako odpowiedź na je => correct',
      validateFrenchResponse(baseExercise, "Ja", grammarDatabase, progressStore).status === "correct"
    ),
    assert(
      '"ja." jako odpowiedź na je => correct',
      validateFrenchResponse(baseExercise, "ja.", grammarDatabase, progressStore).status === "correct"
    ),
    assert(
      "pusta odpowiedź => wrong",
      validateFrenchResponse(baseExercise, "", grammarDatabase, progressStore).status === "wrong"
    ),
    assert(
      "pusta odpowiedź => shouldCountForMastery === false",
      validateFrenchResponse(baseExercise, "", grammarDatabase, progressStore).shouldCountForMastery === false
    ),
    assert(
      "pusta odpowiedź => correction === null",
      validateFrenchResponse(baseExercise, "", grammarDatabase, progressStore).correction === null
    ),
    assert(
      "pusta odpowiedź => structuredDiagnosis targetGrammar jest puste",
      validateFrenchResponse(baseExercise, "", grammarDatabase, progressStore).structuredDiagnosis?.targetGrammar === ""
    ),
    assert(
      "pusta odpowiedź => structuredDiagnosis correctFragment jest puste",
      validateFrenchResponse(baseExercise, "", grammarDatabase, progressStore).structuredDiagnosis?.correctFragment === ""
    ),
    assert(
      "pusta odpowiedź => structuredDiagnosis examples jest puste",
      validateFrenchResponse(baseExercise, "", grammarDatabase, progressStore).structuredDiagnosis?.examples?.length === 0
    )
  ];

  const apostropheExercise = {
    ...baseExercise,
    id: "subject-pronouns-apostrophe-test",
    expectedAnswer: "j'",
    acceptedAnswers: ["j’"]
  };
  tests.push(assert(
    "apostrof ' i ’ traktowane jako równoważne",
    validateFrenchResponse(apostropheExercise, "j’", grammarDatabase, progressStore).status === "correct"
  ));

  const accentExercise = {
    ...baseExercise,
    id: "accent-test",
    expectedAnswer: "français",
    acceptedAnswers: ["français"]
  };
  const accentResult = validateFrenchResponse(accentExercise, "francais", grammarDatabase, progressStore);
  tests.push(assert(
    "brak akcentu daje almost, jeśli expected ma akcent",
    accentResult.status === "almost" && accentResult.warningTags.includes("missing-accents")
  ));

  const masteryStore = new ProgressStore(new MemoryStorage());
  const wrongResult = validateFrenchResponse(baseExercise, "ty", grammarDatabase, masteryStore);
  masteryStore.recordAttempt(baseExercise, wrongResult, "ty");
  tests.push(assert(
    "błędna odpowiedź nie zwiększa mastery",
    masteryStore.getModuleProgress("subject-pronouns").masteryScore === 0
  ));

  const tuProduction = {
    id: "subject-pronouns-prod-002",
    moduleId: "subject-pronouns",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Ty mówisz po francusku.",
    instructionPl: "Napisz całe zdanie.",
    miniRulePl: "ty = tu. Forma z tu to Tu parles.",
    targetGrammar: ["subject-pronouns"],
    expectedAnswer: "Tu parles français.",
    acceptedAnswers: ["Tu parles français", "tu parles français"],
    feedbackCorrectPl: "Dobrze. Tu parles français.",
    feedbackWrongPl: "Nie. Poprawnie: Tu parles français.",
    errorTags: ["wrong_conjugation"]
  };
  const tuResult = validateFrenchResponse(tuProduction, "Tu parle", grammarDatabase, progressStore);
  tests.push(assert(
    '"Tu parle" diagnozuje złą odmianę tu parles',
    ["wrong", "almost"].includes(tuResult.status) &&
      tuResult.correction === "Tu parles français." &&
      tuResult.structuredDiagnosis?.errorType === "wrong_conjugation"
  ));

  const elleBlank = {
    id: "subject-pronouns-check-002",
    moduleId: "subject-pronouns",
    phase: "checkpoint",
    type: "short_answer",
    promptPl: "Uzupełnij: ___ parle français. / Ona mówi po francusku.",
    instructionPl: "Wpisz brakujący zaimek.",
    miniRulePl: "ona = elle.",
    targetGrammar: ["subject-pronouns"],
    expectedAnswer: "elle",
    acceptedAnswers: ["elle"],
    feedbackCorrectPl: "Dobrze. Elle parle français.",
    feedbackWrongPl: "Nie. Ona to elle.",
    errorTags: ["elle-meaning"]
  };
  const elleBlankResult = validateFrenchResponse(elleBlank, "Elle parle français.", grammarDatabase, progressStore);
  tests.push(assert(
    "fill blank z całym zdaniem daje almost i prosi tylko o zaimek",
    elleBlankResult.status === "almost" &&
      elleBlankResult.correction === "elle" &&
      elleBlankResult.messagePl.includes("wpisz tylko brakujący zaimek")
  ));

  const franceProduction = {
    id: "subject-pronouns-prod-005",
    moduleId: "subject-pronouns",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Lubię Francję.",
    instructionPl: "Napisz całe zdanie.",
    miniRulePl: "Je przed aime skraca się do J'.",
    targetGrammar: ["je-elision"],
    expectedAnswer: "J'aime la France.",
    acceptedAnswers: ["J'aime la France", "J’aime la France."],
    feedbackCorrectPl: "Dobrze. J'aime la France.",
    feedbackWrongPl: "Nie. Poprawnie: J'aime la France.",
    errorTags: ["je-elision"]
  };
  const franceResult = validateFrenchResponse(franceProduction, "J’aime France.", grammarDatabase, progressStore);
  tests.push(assert(
    "J’aime France diagnozuje brakujące la, nie złą elizję",
    ["wrong", "almost"].includes(franceResult.status) &&
      franceResult.structuredDiagnosis?.errorType === "missing_article" &&
      franceResult.structuredDiagnosis?.allowedExplanationPl.includes("la")
  ));

  const elleProduction = {
    id: "subject-pronouns-prod-004",
    moduleId: "subject-pronouns",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Ona mówi po francusku.",
    instructionPl: "Napisz całe zdanie.",
    miniRulePl: "ona = elle. Elle stoi przed czasownikiem parle.",
    targetGrammar: ["subject-pronouns"],
    expectedAnswer: "Elle parle français.",
    acceptedAnswers: ["Elle parle français", "elle parle français"],
    feedbackCorrectPl: "Dobrze. Elle parle français.",
    feedbackWrongPl: "Nie. Poprawnie: Elle parle français.",
    errorTags: ["wrong_conjugation"]
  };
  const elleProductionResult = validateFrenchResponse(elleProduction, "Elle parles français.", grammarDatabase, progressStore);
  tests.push(assert(
    "Elle parles diagnozuje, że dla elle jest parle bez -s",
    ["wrong", "almost"].includes(elleProductionResult.status) &&
      elleProductionResult.structuredDiagnosis?.errorType === "wrong_conjugation" &&
      elleProductionResult.structuredDiagnosis?.allowedExplanationPl.includes("bez końcowego -s")
  ));

  const etreGuidedJe = {
    id: "etre-guided-001",
    moduleId: "etre",
    phase: "guided",
    type: "short_answer",
    promptPl: "Uzupełnij: Je ___ Damian.",
    instructionPl: "Wpisz tylko brakującą formę être.",
    miniRulePl: "Po je używamy suis.",
    targetGrammar: ["etre"],
    expectedAnswer: "suis",
    acceptedAnswers: ["suis"],
    feedbackCorrectPl: "Dobrze. Je suis Damian.",
    feedbackWrongPl: "Nie. Po je używamy suis.",
    errorTags: ["wrong_etre_form"]
  };
  const etreGuidedCorrect = validateFrenchResponse(etreGuidedJe, "suis", grammarDatabase, progressStore);
  tests.push(assert(
    "être guided: Je ___ Damian + suis => correct",
    etreGuidedCorrect.status === "correct"
  ));

  const etreGuidedFullSentence = validateFrenchResponse(etreGuidedJe, "Je suis Damian", grammarDatabase, progressStore);
  tests.push(assert(
    "être guided: całe zdanie zamiast luki => almost",
    etreGuidedFullSentence.status === "almost" &&
      etreGuidedFullSentence.messagePl.includes("wpisz tylko brakującą formę")
  ));

  const etreProdJe = {
    id: "etre-prod-001",
    moduleId: "etre",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Jestem Damian.",
    instructionPl: "Napisz całe zdanie.",
    miniRulePl: "Po je używamy suis.",
    targetGrammar: ["etre"],
    expectedAnswer: "Je suis Damian.",
    acceptedAnswers: ["Je suis Damian", "je suis Damian"],
    feedbackCorrectPl: "Dobrze. Je suis Damian.",
    feedbackWrongPl: "Nie. Poprawnie: Je suis Damian.",
    errorTags: ["wrong_etre_form"]
  };
  tests.push(assert(
    "être production: Je suis Damian. => correct",
    validateFrenchResponse(etreProdJe, "Je suis Damian.", grammarDatabase, progressStore).status === "correct"
  ));

  const etreProdTu = {
    id: "etre-prod-002",
    moduleId: "etre",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Ty jesteś studentem.",
    instructionPl: "Napisz całe zdanie.",
    miniRulePl: "Po tu używamy es.",
    targetGrammar: ["etre"],
    grammarTargets: ["tu es"],
    lexicalItems: [
      {
        plText: "studentem",
        lexiconId: "student-etudiant",
        requiredForm: "étudiant",
        role: "support_vocab"
      }
    ],
    expectedAnswer: "Tu es étudiant.",
    acceptedAnswers: ["Tu es étudiant", "tu es étudiant"],
    feedbackCorrectPl: "Dobrze. Tu es étudiant.",
    feedbackWrongPl: "Nie. Poprawnie: Tu es étudiant.",
    errorTags: ["wrong_etre_form"]
  };
  const etreTuWrong = validateFrenchResponse(etreProdTu, "Tu suis étudiant.", grammarDatabase, progressStore);
  tests.push(assert(
    "être production: Tu suis étudiant diagnozuje wrong_etre_form",
    ["wrong", "almost"].includes(etreTuWrong.status) &&
      etreTuWrong.correction === "Tu es étudiant." &&
      etreTuWrong.structuredDiagnosis?.errorType === "wrong_etre_form"
  ));

  const etreTuLexical = validateFrenchResponse(etreProdTu, "Tu es estudient.", grammarDatabase, progressStore);
  tests.push(assert(
    "leksyka: Tu es estudient ma dobrą gramatykę i prawie dobrą leksykę",
    etreTuLexical.status === "almost" &&
      etreTuLexical.grammarStatus === "correct" &&
      etreTuLexical.lexicalStatus === "almost" &&
      etreTuLexical.lexicalErrorTag === "student-etudiant" &&
      etreTuLexical.errorTag === "lexical_spelling"
  ));

  const etreTuMissingLexical = validateFrenchResponse(etreProdTu, "Tu es", grammarDatabase, progressStore);
  tests.push(assert(
    "leksyka: Tu es ma dobrą gramatykę, ale brakuje étudiant",
    etreTuMissingLexical.status === "wrong" &&
      etreTuMissingLexical.grammarStatus === "correct" &&
      etreTuMissingLexical.lexicalStatus === "wrong" &&
      etreTuMissingLexical.spellingStatus === "not_checked" &&
      etreTuMissingLexical.errorTag === "missing_lexical_item" &&
      etreTuMissingLexical.lexicalErrorTag === "student-etudiant" &&
      etreTuMissingLexical.explanationPl.includes("étudiant") &&
      !etreTuMissingLexical.explanationPl.includes("Po tu używamy es")
  ));

  const etreTuGrammarWrongLexicalOk = validateFrenchResponse(etreProdTu, "Tu est étudiant.", grammarDatabase, progressStore);
  tests.push(assert(
    "leksyka: Tu est étudiant ma błąd gramatyczny, ale słowo étudiant jest poprawne",
    etreTuGrammarWrongLexicalOk.status === "wrong" &&
      etreTuGrammarWrongLexicalOk.grammarStatus === "wrong" &&
      etreTuGrammarWrongLexicalOk.lexicalStatus === "correct" &&
      etreTuGrammarWrongLexicalOk.spellingStatus === "correct" &&
      etreTuGrammarWrongLexicalOk.errorTag === "wrong_etre_form" &&
      etreTuGrammarWrongLexicalOk.structuredDiagnosis?.errorType === "wrong_etre_form"
  ));

  const lexicalStore = new ProgressStore(new MemoryStorage());
  lexicalStore.recordAttempt(etreProdTu, etreTuLexical, "Tu es estudient.", {
    usedLexicalHelp: true,
    lexicalHelpItems: ["student-etudiant"]
  });
  const lexicalAttempt = lexicalStore.getState().attempts.at(-1);
  tests.push(assert(
    "użycie pomocy leksykalnej zapisuje się w metadanych próby",
    lexicalAttempt.usedLexicalHelp === true &&
      lexicalAttempt.lexicalHelpItems.includes("student-etudiant") &&
      lexicalAttempt.lexicalStatus === "almost"
  ));

  const etreProdIls = {
    id: "etre-prod-007",
    moduleId: "etre",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Oni są zadowoleni.",
    instructionPl: "Napisz całe zdanie.",
    miniRulePl: "Po ils używamy sont.",
    targetGrammar: ["etre"],
    expectedAnswer: "Ils sont contents.",
    acceptedAnswers: ["Ils sont contents", "ils sont contents"],
    feedbackCorrectPl: "Dobrze. Ils sont contents.",
    feedbackWrongPl: "Nie. Poprawnie: Ils sont contents.",
    errorTags: ["wrong_etre_form"]
  };
  const etreIlsWrong = validateFrenchResponse(etreProdIls, "Ils est contents.", grammarDatabase, progressStore);
  tests.push(assert(
    "être production: Ils est contents koryguje na Ils sont contents",
    ["wrong", "almost"].includes(etreIlsWrong.status) &&
      etreIlsWrong.correction === "Ils sont contents." &&
      etreIlsWrong.structuredDiagnosis?.correctFragment === "sont"
  ));

  const avoirProdJai = {
    id: "avoir-prod-001",
    moduleId: "avoir",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Mam kawę.",
    instructionPl: "Napisz całe zdanie.",
    miniRulePl: "Je przed ai skraca się do j’.",
    targetGrammar: ["avoir"],
    expectedAnswer: "J’ai un café.",
    acceptedAnswers: ["J’ai un café", "J'ai un café"],
    feedbackCorrectPl: "Dobrze. J’ai un café.",
    feedbackWrongPl: "Nie. Poprawnie: J’ai un café.",
    errorTags: ["avoir_wrong_form"]
  };
  tests.push(assert(
    "avoir: J’ai un café => correct",
    validateFrenchResponse(avoirProdJai, "J'ai un café.", grammarDatabase, progressStore).status === "correct"
  ));
  const jeAiWrong = validateFrenchResponse(avoirProdJai, "Je ai un café.", grammarDatabase, progressStore);
  tests.push(assert(
    "avoir: je ai diagnozuje brak elizji",
    jeAiWrong.status === "almost" &&
      jeAiWrong.structuredDiagnosis?.errorType === "jai_elision_missing"
  ));

  const avoirTu = {
    id: "avoir-prod-002",
    moduleId: "avoir",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Ty masz książkę.",
    instructionPl: "Napisz całe zdanie.",
    targetGrammar: ["avoir"],
    expectedAnswer: "Tu as un livre.",
    acceptedAnswers: ["Tu as un livre"],
    feedbackCorrectPl: "Dobrze. Tu as un livre.",
    feedbackWrongPl: "Nie. Poprawnie: Tu as un livre.",
    errorTags: ["avoir_wrong_form"]
  };
  const tuAWrong = validateFrenchResponse(avoirTu, "Tu a un livre.", grammarDatabase, progressStore);
  tests.push(assert(
    "avoir: tu a diagnozuje tu as",
    tuAWrong.structuredDiagnosis?.errorType === "avoir_wrong_form" &&
      tuAWrong.structuredDiagnosis?.correctFragment === "as"
  ));

  const avoirNous = {
    id: "avoir-prod-004",
    moduleId: "avoir",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: My mamy psa.",
    targetGrammar: ["avoir"],
    expectedAnswer: "Nous avons un chien.",
    acceptedAnswers: ["Nous avons un chien"],
    feedbackWrongPl: "Nie. Poprawnie: Nous avons un chien.",
    errorTags: ["avoir_wrong_form"]
  };
  tests.push(assert(
    "avoir: nous avez diagnozuje nous avons",
    validateFrenchResponse(avoirNous, "Nous avez un chien.", grammarDatabase, progressStore).structuredDiagnosis?.correctFragment === "avons"
  ));

  const avoirVous = {
    id: "avoir-check-001",
    moduleId: "avoir",
    phase: "checkpoint",
    type: "short_answer",
    promptPl: "Uzupełnij: Vous ___ un livre.",
    targetGrammar: ["avoir"],
    expectedAnswer: "avez",
    acceptedAnswers: ["avez"],
    feedbackWrongPl: "Nie. Po vous używamy avez.",
    errorTags: ["avoir_wrong_form"]
  };
  tests.push(assert(
    "avoir: vous avons diagnozuje vous avez",
    validateFrenchResponse({ ...avoirVous, expectedAnswer: "Vous avez un livre." }, "Vous avons un livre.", grammarDatabase, progressStore).structuredDiagnosis?.correctFragment === "avez"
  ));

  const avoirIls = {
    id: "avoir-prod-004",
    moduleId: "avoir",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Oni mają książki.",
    targetGrammar: ["avoir"],
    expectedAnswer: "Ils ont des livres.",
    acceptedAnswers: ["Ils ont des livres"],
    feedbackWrongPl: "Nie. Poprawnie: Ils ont des livres.",
    errorTags: ["avoir_wrong_form"]
  };
  tests.push(assert(
    "avoir: ils a diagnozuje ils ont",
    validateFrenchResponse(avoirIls, "Ils a des livres.", grammarDatabase, progressStore).structuredDiagnosis?.correctFragment === "ont"
  ));

  const simpleEtre = {
    id: "simple-sentence-prod-test-etre",
    moduleId: "simple-sentence",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Jestem studentem.",
    targetGrammar: ["simple-sentence", "etre"],
    grammarTargets: ["je suis"],
    expectedAnswer: "Je suis étudiant.",
    acceptedAnswers: ["Je suis étudiant"],
    feedbackCorrectPl: "Dobrze. Je suis étudiant.",
    feedbackWrongPl: "Nie. Poprawnie: Je suis étudiant.",
    errorTags: ["sentence_order", "wrong_etre_form"]
  };
  const simpleTuEtre = {
    ...simpleEtre,
    id: "simple-sentence-prod-test-tu",
    promptPl: "Napisz po francusku: Ty jesteś zadowolony.",
    grammarTargets: ["tu es"],
    expectedAnswer: "Tu es content.",
    acceptedAnswers: ["Tu es content"]
  };
  const simpleAvoir = {
    ...simpleEtre,
    id: "simple-sentence-prod-test-avoir",
    promptPl: "Napisz po francusku: Mam kawę.",
    targetGrammar: ["simple-sentence", "avoir"],
    grammarTargets: ["j’ai"],
    expectedAnswer: "J’ai un café.",
    acceptedAnswers: ["J’ai un café", "J'ai un café"],
    errorTags: ["sentence_order", "avoir_wrong_form"]
  };
  const simpleNousAvoir = {
    ...simpleAvoir,
    id: "simple-sentence-prod-test-nous",
    promptPl: "Napisz po francusku: Mamy samochód.",
    grammarTargets: ["nous avons"],
    expectedAnswer: "Nous avons une voiture.",
    acceptedAnswers: ["Nous avons une voiture"]
  };
  tests.push(assert(
    "simple-sentence: akceptuje Je suis étudiant.",
    validateFrenchResponse(simpleEtre, "Je suis étudiant.", grammarDatabase, progressStore).status === "correct"
  ));
  tests.push(assert(
    "simple-sentence: akceptuje Tu es content.",
    validateFrenchResponse(simpleTuEtre, "Tu es content.", grammarDatabase, progressStore).status === "correct"
  ));
  tests.push(assert(
    "simple-sentence: akceptuje J’ai un café.",
    validateFrenchResponse(simpleAvoir, "J’ai un café.", grammarDatabase, progressStore).status === "correct"
  ));
  tests.push(assert(
    "simple-sentence: akceptuje Nous avons une voiture.",
    validateFrenchResponse(simpleNousAvoir, "Nous avons une voiture.", grammarDatabase, progressStore).status === "correct"
  ));
  const wrongOrder = validateFrenchResponse(simpleEtre, "Suis je étudiant.", grammarDatabase, progressStore);
  tests.push(assert(
    "simple-sentence: odrzuca Suis je étudiant jako sentence_order",
    wrongOrder.status === "wrong" &&
      wrongOrder.structuredDiagnosis?.errorType === "sentence_order"
  ));
  tests.push(assert(
    "simple-sentence: odrzuca Tu suis content przez lokalną odmianę être",
    validateFrenchResponse(simpleTuEtre, "Tu suis content.", grammarDatabase, progressStore).structuredDiagnosis?.errorType === "wrong_etre_form"
  ));
  tests.push(assert(
    "simple-sentence: odrzuca Je a un café przez lokalną odmianę avoir",
    validateFrenchResponse(simpleAvoir, "Je a un café.", grammarDatabase, progressStore).structuredDiagnosis?.errorType === "avoir_wrong_form"
  ));
  tests.push(assert(
    "simple-sentence: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(simpleEtre, "", grammarDatabase, progressStore).correction === null
  ));

  const erParlerProduction = {
    id: "er-test-parler-tu",
    moduleId: "er-verbs-present",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: Mówisz po francusku.",
    targetGrammar: ["er-verbs-present"],
    grammarTargets: ["tu parles"],
    subjectPronoun: "tu",
    verbInfinitive: "parler",
    expectedAnswer: "Tu parles français.",
    acceptedAnswers: ["Tu parles français"],
    feedbackCorrectPl: "Dobrze. Tu parles français.",
    feedbackWrongPl: "Nie. Poprawnie: Tu parles français.",
    errorTags: ["er_wrong_ending"]
  };
  const erForms = [
    ["Je parle français.", "je", "Je parle français."],
    ["Tu parles français.", "tu", "Tu parles français."],
    ["Il parle français.", "il", "Il parle français."],
    ["Nous parlons français.", "nous", "Nous parlons français."],
    ["Vous parlez français.", "vous", "Vous parlez français."],
    ["Ils parlent français.", "ils", "Ils parlent français."]
  ];
  for (const [answer, pronoun, expectedAnswer] of erForms) {
    const exercise = {
      ...erParlerProduction,
      id: `er-test-${pronoun}`,
      subjectPronoun: pronoun,
      grammarTargets: [normalizeErTarget(pronoun)],
      expectedAnswer,
      acceptedAnswers: [expectedAnswer.replace(/\.$/, "")]
    };
    tests.push(assert(
      `-er: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  }
  const erAimer = {
    ...erParlerProduction,
    id: "er-test-aimer",
    promptPl: "Napisz po francusku: Lubię kawę.",
    subjectPronoun: "j’",
    verbInfinitive: "aimer",
    grammarTargets: ["j’aime"],
    expectedAnswer: "J’aime le café.",
    acceptedAnswers: ["J'aime le café"]
  };
  const erHabiter = {
    ...erParlerProduction,
    id: "er-test-habiter",
    promptPl: "Napisz po francusku: Mieszkam w Polsce.",
    subjectPronoun: "j’",
    verbInfinitive: "habiter",
    grammarTargets: ["j’habite"],
    expectedAnswer: "J’habite en Pologne.",
    acceptedAnswers: ["J'habite en Pologne"]
  };
  tests.push(assert("-er: akceptuje J’aime le café.", validateFrenchResponse(erAimer, "J’aime le café.", grammarDatabase, progressStore).status === "correct"));
  tests.push(assert("-er: akceptuje J’habite en Pologne.", validateFrenchResponse(erHabiter, "J’habite en Pologne.", grammarDatabase, progressStore).status === "correct"));
  [
    [erParlerProduction, "Tu parle français."],
    [{ ...erParlerProduction, subjectPronoun: "il", expectedAnswer: "Il parle français.", grammarTargets: ["il parle"] }, "Il parles français."],
    [{ ...erParlerProduction, subjectPronoun: "nous", expectedAnswer: "Nous parlons français.", grammarTargets: ["nous parlons"] }, "Nous parlez français."],
    [{ ...erParlerProduction, subjectPronoun: "vous", expectedAnswer: "Vous parlez français.", grammarTargets: ["vous parlez"] }, "Vous parlons français."],
    [{ ...erParlerProduction, subjectPronoun: "ils", expectedAnswer: "Ils parlent français.", grammarTargets: ["ils parlent"] }, "Ils parle français."]
  ].forEach(([exercise, answer]) => {
    const result = validateFrenchResponse(exercise, answer, grammarDatabase, progressStore);
    tests.push(assert(
      `-er: odrzuca ${answer} jako er_wrong_ending`,
      result.status === "wrong" && result.structuredDiagnosis?.errorType === "er_wrong_ending"
    ));
  });
  const aimerEndingWrong = validateFrenchResponse(erAimer, "Je aimes le café.", grammarDatabase, progressStore);
  tests.push(assert(
    "-er: odrzuca Je aimes le café.",
    aimerEndingWrong.status === "wrong" && aimerEndingWrong.structuredDiagnosis?.errorType === "er_wrong_ending"
  ));
  const habiterElision = validateFrenchResponse(erHabiter, "Je habite en Pologne.", grammarDatabase, progressStore);
  tests.push(assert(
    "-er: Je habite wskazuje potrzebną elizję j’habite",
    ["wrong", "almost"].includes(habiterElision.status) &&
      habiterElision.structuredDiagnosis?.errorType === "je_elision_er"
  ));
  tests.push(assert(
    "-er: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(erParlerProduction, "", grammarDatabase, progressStore).correction === null
  ));

  const negationExercise = (id, expectedAnswer, subjectPronoun, verbInfinitive, negatedVerbForm) => ({
    id,
    moduleId: "negation-ne-pas",
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz proste zdanie przeczące.",
    targetGrammar: ["negation-ne-pas"],
    grammarTargets: ["negation_wraps_verb"],
    subjectPronoun,
    verbInfinitive,
    negatedVerbForm,
    expectedAnswer,
    acceptedAnswers: [expectedAnswer.replace(/\.$/, "")],
    feedbackCorrectPl: "Dobrze.",
    feedbackWrongPl: `Nie. Poprawnie: ${expectedAnswer}`,
    errorTags: ["negation_wrong_order"]
  });
  const negParleJe = negationExercise("neg-test-je-parle", "Je ne parle pas français.", "je", "parler", "parle");
  const negParleTu = negationExercise("neg-test-tu-parles", "Tu ne parles pas français.", "tu", "parler", "parles");
  const negAime = negationExercise("neg-test-aime", "Je n’aime pas le café.", "je", "aimer", "aime");
  const negHabite = negationExercise("neg-test-habite", "Je n’habite pas en Pologne.", "je", "habiter", "habite");
  const negEst = negationExercise("neg-test-est", "Il n’est pas content.", "il", "être", "est");
  const negSommes = negationExercise("neg-test-sommes", "Nous ne sommes pas à la maison.", "nous", "être", "sommes");
  const negTravaillez = negationExercise("neg-test-travaillez", "Vous ne travaillez pas.", "vous", "travailler", "travaillez");
  [
    [negParleJe, "Je ne parle pas français."],
    [negParleTu, "Tu ne parles pas français."],
    [negAime, "Je n’aime pas le café."],
    [negHabite, "Je n’habite pas en Pologne."],
    [negEst, "Il n’est pas content."],
    [negSommes, "Nous ne sommes pas à la maison."],
    [negTravaillez, "Vous ne travaillez pas."]
  ].forEach(([exercise, answer]) => {
    tests.push(assert(
      `negation-ne-pas: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    [negParleJe, "Je parle ne pas français.", "negation_wrong_order"],
    [negParleJe, "Ne je parle pas français.", "negation_wrong_order"],
    [negParleJe, "Je ne parle français pas.", "negation_wrong_order"],
    [negParleJe, "Je parle pas français.", "missing_ne"],
    [negParleJe, "Je ne parle français.", "missing_pas"],
    [negAime, "Je ne aime pas le café.", "ne_elision"],
    [negEst, "Il ne est pas content.", "ne_elision"],
    [negParleTu, "Tu ne parle pas français.", "negation_wrong_verb_form"],
    [negAime, "Je n’aimes pas le café.", "negation_wrong_verb_form"]
  ].forEach(([exercise, answer, errorType]) => {
    const validation = validateFrenchResponse(exercise, answer, grammarDatabase, progressStore);
    tests.push(assert(
      `negation-ne-pas: odrzuca ${answer} jako ${errorType}`,
      validation.status === "wrong" && validation.structuredDiagnosis?.errorType === errorType
    ));
  });
  tests.push(assert(
    "negation-ne-pas: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(negParleJe, "", grammarDatabase, progressStore).correction === null
  ));

  // simple-questions validation tests
  const questionExercise = (id, expectedAnswer, acceptedAnswers = []) => ({
    id,
    moduleId: "simple-questions",
    phase: "production",
    type: "short_answer",
    targetGrammar: ["simple-questions"],
    expectedAnswer,
    acceptedAnswers: [expectedAnswer, ...acceptedAnswers],
    feedbackCorrectPl: "Dobrze.",
    feedbackWrongPl: `Nie. Poprawnie: ${expectedAnswer}`
  });

  const qParlesTu = questionExercise("q-parles-tu", "Est-ce que tu parles français ?", ["Tu parles français ?", "Parles-tu français ?"]);
  const qIlEstContent = questionExercise("q-il-est-content", "Il est content ?", ["Est-ce qu'il est content ?", "Est-ce qu’il est content ?", "Est-il content ?"]);
  const qVousTravaillez = questionExercise("q-vous-travaillez", "Est-ce que vous travaillez ?", ["Vous travaillez ?", "Travaillez-vous ?"]);
  const qNousSommes = questionExercise("q-nous-sommes", "Est-ce que nous sommes à la maison ?", ["Nous sommes à la maison ?", "Sommes-nous à la maison ?"]);
  const qIlAime = questionExercise("q-il-aime", "Est-ce qu'il aime le café ?", ["Est-ce qu’il aime le café ?", "Aime-t-il le café ?", "Il aime le café ?"]);
  const qElleHabite = questionExercise("q-elle-habite", "Est-ce qu'elle habite en Pologne ?", ["Est-ce qu’elle habite en Pologne ?", "Habite-t-elle en Pologne ?", "Elle habite en Pologne ?"]);
  const qAimesTu = questionExercise("q-aimes-tu", "Aimes-tu le café ?", ["Est-ce que tu aimes le café ?", "Tu aimes le café ?"]);
  const qEtesVous = questionExercise("q-etes-vous", "Êtes-vous contents ?", ["Est-ce que vous êtes contents ?", "Vous êtes contents ?"]);
  const qAvezVous = questionExercise("q-avez-vous", "Avez-vous une voiture ?", ["Est-ce que vous avez une voiture ?", "Vous avez une voiture ?"]);

  [
    [qParlesTu, "Tu parles français ?"],
    [qIlEstContent, "Il est content ?"],
    [qParlesTu, "Est-ce que tu parles français ?"],
    [qVousTravaillez, "Est-ce que vous travaillez ?"],
    [qNousSommes, "Est-ce que nous sommes à la maison ?"],
    [qIlAime, "Est-ce qu’il aime le café ?"],
    [qElleHabite, "Est-ce qu’elle habite en Pologne ?"],
    [qParlesTu, "Parles-tu français ?"],
    [qAimesTu, "Aimes-tu le café ?"],
    [qEtesVous, "Êtes-vous contents ?"],
    [qAvezVous, "Avez-vous une voiture ?"]
  ].forEach(([exercise, answer]) => {
    tests.push(assert(
      `simple-questions: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  });

  [
    [qParlesTu, "Est tu parles français ?", "question_missing_est_ce_que"],
    [qParlesTu, "Tu est-ce que parles français ?", "question_wrong_order"],
    [qIlAime, "Est-ce que il aime le café ?", "question_wrong_elision"],
    [qParlesTu, "Parles tu français ?", "question_missing_hyphen"],
    [qParlesTu, "Tu parle français ?", "question_wrong_verb_form"],
    [qParlesTu, "Est-ce que tu parle français ?", "question_wrong_verb_form"]
  ].forEach(([exercise, answer, errorType]) => {
    const validation = validateFrenchResponse(exercise, answer, grammarDatabase, progressStore);
    tests.push(assert(
      `simple-questions: odrzuca ${answer} jako ${errorType}`,
      validation.status === "wrong" && validation.structuredDiagnosis?.errorType === errorType
    ));
  });

  // indefinite-articles validation tests
  const articleExercise = (id, expectedAnswer, articleNoun, nounGender, nounNumber) => ({
    id,
    moduleId: "indefinite-articles",
    phase: "production",
    type: "short_answer",
    promptPl: "Dobierz rodzajnik nieokreślony.",
    targetGrammar: ["indefinite-articles"],
    grammarTargets: ["article_test"],
    articleNoun,
    nounGender,
    nounNumber,
    expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    feedbackCorrectPl: "Dobrze.",
    feedbackWrongPl: `Nie. Poprawnie: ${expectedAnswer}`
  });

  [
    [articleExercise("article-un-cafe", "un café", "café", "m", "singular"), "un café"],
    [articleExercise("article-une-voiture", "une voiture", "voiture", "f", "singular"), "une voiture"],
    [articleExercise("article-des-cafes", "des cafés", "cafés", "m", "plural"), "des cafés"],
    [articleExercise("article-des-voitures", "des voitures", "voitures", "f", "plural"), "des voitures"],
    [articleExercise("article-jai-cafe", "J’ai un café.", "café", "m", "singular"), "J’ai un café."],
    [articleExercise("article-jai-voiture", "J’ai une voiture.", "voiture", "f", "singular"), "J’ai une voiture."],
    [articleExercise("article-nous-cafes", "Nous avons des cafés.", "cafés", "m", "plural"), "Nous avons des cafés."],
    [articleExercise("article-cest-livre", "C’est un livre.", "livre", "m", "singular"), "C’est un livre."],
    [articleExercise("article-cest-maison", "C’est une maison.", "maison", "f", "singular"), "C’est une maison."],
    [articleExercise("article-ce-sont-livres", "Ce sont des livres.", "livres", "m", "plural"), "Ce sont des livres."]
  ].forEach(([exercise, answer]) => {
    tests.push(assert(
      `indefinite-articles: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  });

  [
    [articleExercise("bad-cafe", "un café", "café", "m", "singular"), "une café", "article_wrong_gender"],
    [articleExercise("bad-voiture", "une voiture", "voiture", "f", "singular"), "un voiture", "article_wrong_gender"],
    [articleExercise("bad-voitures-un", "des voitures", "voitures", "f", "plural"), "un voitures", "article_wrong_number"],
    [articleExercise("bad-voitures-une", "des voitures", "voitures", "f", "plural"), "une voitures", "article_wrong_number"],
    [articleExercise("bad-voiture-des", "une voiture", "voiture", "f", "singular"), "des voiture", "article_wrong_number"],
    [articleExercise("bad-missing", "J’ai une voiture.", "voiture", "f", "singular"), "J’ai voiture.", "article_missing"],
    [articleExercise("bad-full-gender", "J’ai une voiture.", "voiture", "f", "singular"), "J’ai un voiture.", "article_wrong_gender"],
    [articleExercise("bad-livre", "C’est un livre.", "livre", "m", "singular"), "C’est une livre.", "article_wrong_gender"],
    [articleExercise("bad-cafes", "Nous avons des cafés.", "cafés", "m", "plural"), "Nous avons un cafés.", "article_wrong_number"]
  ].forEach(([exercise, answer, tag]) => {
    const validation = validateFrenchResponse(exercise, answer, grammarDatabase, progressStore);
    tests.push(assert(
      `indefinite-articles: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "indefinite-articles: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      articleExercise("article-empty", "J’ai une voiture.", "voiture", "f", "singular"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  // definite-articles validation tests
  const definiteArticleExercise = (id, expectedAnswer, articleNoun, nounGender, nounNumber) => ({
    id,
    moduleId: "definite-articles",
    phase: "production",
    type: "short_answer",
    promptPl: "Dobierz rodzajnik określony.",
    targetGrammar: ["definite-articles"],
    grammarTargets: ["definite_article_test"],
    articleNoun,
    nounGender,
    nounNumber,
    expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    feedbackCorrectPl: "Dobrze.",
    feedbackWrongPl: `Nie. Poprawnie: ${expectedAnswer}`
  });

  [
    [definiteArticleExercise("def-le-cafe", "le café", "café", "m", "singular"), "le café"],
    [definiteArticleExercise("def-la-voiture", "la voiture", "voiture", "f", "singular"), "la voiture"],
    [definiteArticleExercise("def-l-ecole", "l’école", "école", "f", "singular"), "l’école"],
    [definiteArticleExercise("def-l-etudiant", "l’étudiant", "étudiant", "m", "singular"), "l’étudiant"],
    [definiteArticleExercise("def-les-cafes", "les cafés", "cafés", "m", "plural"), "les cafés"],
    [definiteArticleExercise("def-les-voitures", "les voitures", "voitures", "f", "plural"), "les voitures"],
    [definiteArticleExercise("def-jaime-cafe", "J’aime le café.", "café", "m", "singular"), "J’aime le café."],
    [definiteArticleExercise("def-regarde-voiture", "Je regarde la voiture.", "voiture", "f", "singular"), "Je regarde la voiture."],
    [definiteArticleExercise("def-jaime-ecole", "J’aime l’école.", "école", "f", "singular"), "J’aime l’école."],
    [definiteArticleExercise("def-regardons-livres", "Nous regardons les livres.", "livres", "m", "plural"), "Nous regardons les livres."]
  ].forEach(([exercise, answer]) => {
    tests.push(assert(
      `definite-articles: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  });

  [
    [definiteArticleExercise("def-bad-cafe", "le café", "café", "m", "singular"), "la café", "definite_article_wrong_gender"],
    [definiteArticleExercise("def-bad-voiture", "la voiture", "voiture", "f", "singular"), "le voiture", "definite_article_wrong_gender"],
    [definiteArticleExercise("def-bad-ecole", "l’école", "école", "f", "singular"), "le école", "definite_article_elision_missing"],
    [definiteArticleExercise("def-bad-etudiant", "l’étudiant", "étudiant", "m", "singular"), "la étudiant", "definite_article_elision_missing"],
    [definiteArticleExercise("def-bad-voitures", "les voitures", "voitures", "f", "plural"), "le voitures", "definite_article_wrong_number"],
    [definiteArticleExercise("def-bad-voiture-les", "la voiture", "voiture", "f", "singular"), "les voiture", "definite_article_wrong_number"],
    [definiteArticleExercise("def-bad-missing", "J’aime le café.", "café", "m", "singular"), "J’aime café.", "definite_article_missing"],
    [definiteArticleExercise("def-bad-full-cafe", "J’aime le café.", "café", "m", "singular"), "J’aime la café.", "definite_article_wrong_gender"],
    [definiteArticleExercise("def-bad-full-voiture", "Je regarde la voiture.", "voiture", "f", "singular"), "Je regarde le voiture.", "definite_article_wrong_gender"],
    [definiteArticleExercise("def-bad-full-ecole", "J’aime l’école.", "école", "f", "singular"), "J’aime le école.", "definite_article_elision_missing"],
    [definiteArticleExercise("def-bad-full-livres", "Nous regardons les livres.", "livres", "m", "plural"), "Nous regardons le livres.", "definite_article_wrong_number"]
  ].forEach(([exercise, answer, tag]) => {
    const validation = validateFrenchResponse(exercise, answer, grammarDatabase, progressStore);
    tests.push(assert(
      `definite-articles: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "definite-articles: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      definiteArticleExercise("def-empty", "J’aime le café.", "café", "m", "singular"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  // partitive-articles validation tests
  const partitiveArticleExercise = (id, expectedAnswer, articleNoun) => ({
    id,
    moduleId: "partitive-articles",
    phase: "production",
    type: "short_answer",
    promptPl: "Dobierz rodzajnik cząstkowy.",
    targetGrammar: ["partitive-articles"],
    grammarTargets: ["partitive_article_test"],
    articleNoun,
    expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    feedbackCorrectPl: "Dobrze.",
    feedbackWrongPl: `Nie. Poprawnie: ${expectedAnswer}`
  });

  [
    [partitiveArticleExercise("part-du-cafe", "du café", "café"), "du café"],
    [partitiveArticleExercise("part-du-pain", "du pain", "pain"), "du pain"],
    [partitiveArticleExercise("part-de-la-soupe", "de la soupe", "soupe"), "de la soupe"],
    [partitiveArticleExercise("part-de-la-musique", "de la musique", "musique"), "de la musique"],
    [partitiveArticleExercise("part-de-l-eau", "de l’eau", "eau"), "de l’eau"],
    [partitiveArticleExercise("part-de-l-argent", "de l’argent", "argent"), "de l’argent"],
    [partitiveArticleExercise("part-des-fruits", "des fruits", "fruits"), "des fruits"],
    [partitiveArticleExercise("part-des-legumes", "des légumes", "légumes"), "des légumes"],
    [partitiveArticleExercise("part-bois-cafe", "Je bois du café.", "café"), "Je bois du café."],
    [partitiveArticleExercise("part-mange-soupe", "Je mange de la soupe.", "soupe"), "Je mange de la soupe."],
    [partitiveArticleExercise("part-ai-eau", "J’ai de l’eau.", "eau"), "J’ai de l’eau."],
    [partitiveArticleExercise("part-mangeons-fruits", "Nous mangeons des fruits.", "fruits"), "Nous mangeons des fruits."]
  ].forEach(([exercise, answer]) => {
    tests.push(assert(
      `partitive-articles: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  });

  [
    [partitiveArticleExercise("part-bad-cafe", "du café", "café"), "de la café", "partitive_wrong_gender"],
    [partitiveArticleExercise("part-bad-soupe", "de la soupe", "soupe"), "du soupe", "partitive_wrong_gender"],
    [partitiveArticleExercise("part-bad-eau-la", "de l’eau", "eau"), "de la eau", "partitive_elision_missing"],
    [partitiveArticleExercise("part-bad-eau-du", "de l’eau", "eau"), "du eau", "partitive_elision_missing"],
    [partitiveArticleExercise("part-missing-cafe", "Je bois du café.", "café"), "Je bois café.", "partitive_article_missing"],
    [partitiveArticleExercise("part-definite-cafe", "Je bois du café.", "café"), "Je bois le café.", "partitive_definite_instead_of_partitive"],
    [partitiveArticleExercise("part-full-soupe", "Je mange de la soupe.", "soupe"), "Je mange du soupe.", "partitive_wrong_gender"],
    [partitiveArticleExercise("part-full-eau", "J’ai de l’eau.", "eau"), "J’ai de la eau.", "partitive_elision_missing"],
    [partitiveArticleExercise("part-full-fruits", "Nous mangeons des fruits.", "fruits"), "Nous mangeons les fruits.", "partitive_definite_instead_of_partitive"]
  ].forEach(([exercise, answer, tag]) => {
    const validation = validateFrenchResponse(exercise, answer, grammarDatabase, progressStore);
    tests.push(assert(
      `partitive-articles: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "partitive-articles: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      partitiveArticleExercise("part-empty", "Je bois du café.", "café"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  // contracted-forms validation tests
  const contractedExercise = (id, expectedAnswer, contractedNoun, contractedDirection) => ({
    id,
    moduleId: "contracted-forms",
    phase: "production",
    type: "short_answer",
    promptPl: "Dobierz formę ściągniętą.",
    targetGrammar: ["contracted-forms"],
    grammarTargets: ["contracted_form_test"],
    contractedNoun,
    contractedDirection,
    expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    feedbackCorrectPl: "Dobrze.",
    feedbackWrongPl: `Nie. Poprawnie: ${expectedAnswer}`
  });

  [
    [contractedExercise("contract-au-cinema", "au cinéma", "cinéma", "a"), "au cinéma"],
    [contractedExercise("contract-a-la-maison", "à la maison", "maison", "a"), "à la maison"],
    [contractedExercise("contract-a-l-ecole", "à l’école", "école", "a"), "à l’école"],
    [contractedExercise("contract-aux-toilettes", "aux toilettes", "toilettes", "a"), "aux toilettes"],
    [contractedExercise("contract-du-cinema", "du cinéma", "cinéma", "de"), "du cinéma"],
    [contractedExercise("contract-de-la-maison", "de la maison", "maison", "de"), "de la maison"],
    [contractedExercise("contract-de-l-ecole", "de l’école", "école", "de"), "de l’école"],
    [contractedExercise("contract-des-toilettes", "des toilettes", "toilettes", "de"), "des toilettes"],
    [contractedExercise("contract-vais-cinema", "Je vais au cinéma.", "cinéma", "a"), "Je vais au cinéma."],
    [contractedExercise("contract-vais-maison", "Je vais à la maison.", "maison", "a"), "Je vais à la maison."],
    [contractedExercise("contract-vais-ecole", "Je vais à l’école.", "école", "a"), "Je vais à l’école."],
    [contractedExercise("contract-vais-toilettes", "Je vais aux toilettes.", "toilettes", "a"), "Je vais aux toilettes."],
    [contractedExercise("contract-viens-cinema", "Je viens du cinéma.", "cinéma", "de"), "Je viens du cinéma."],
    [contractedExercise("contract-viens-maison", "Je viens de la maison.", "maison", "de"), "Je viens de la maison."],
    [contractedExercise("contract-viens-ecole", "Je viens de l’école.", "école", "de"), "Je viens de l’école."],
    [contractedExercise("contract-viens-toilettes", "Je viens des toilettes.", "toilettes", "de"), "Je viens des toilettes."]
  ].forEach(([exercise, answer]) => {
    tests.push(assert(
      `contracted-forms: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  });

  [
    [contractedExercise("contract-bad-a-le", "au cinéma", "cinéma", "a"), "à le cinéma", "contracted_a_le_required"],
    [contractedExercise("contract-bad-a-les", "aux toilettes", "toilettes", "a"), "à les toilettes", "contracted_a_les_required"],
    [contractedExercise("contract-bad-de-le", "du cinéma", "cinéma", "de"), "de le cinéma", "contracted_de_le_required"],
    [contractedExercise("contract-bad-de-les", "des toilettes", "toilettes", "de"), "de les toilettes", "contracted_de_les_required"],
    [contractedExercise("contract-bad-au-maison", "à la maison", "maison", "a"), "au maison", "contracted_no_contraction_with_la"],
    [contractedExercise("contract-bad-du-maison", "de la maison", "maison", "de"), "du maison", "contracted_no_contraction_with_la"],
    [contractedExercise("contract-bad-a-la-cinema", "au cinéma", "cinéma", "a"), "à la cinéma", "contracted_wrong_gender"],
    [contractedExercise("contract-bad-de-la-cinema", "du cinéma", "cinéma", "de"), "de la cinéma", "contracted_wrong_gender"],
    [contractedExercise("contract-bad-au-ecole", "à l’école", "école", "a"), "au école", "contracted_no_contraction_with_l"],
    [contractedExercise("contract-bad-du-ecole", "de l’école", "école", "de"), "du école", "contracted_no_contraction_with_l"],
    [contractedExercise("contract-bad-aux-cinema", "au cinéma", "cinéma", "a"), "aux cinéma", "contracted_wrong_number"],
    [contractedExercise("contract-bad-vais-a-le", "Je vais au cinéma.", "cinéma", "a"), "Je vais à le cinéma.", "contracted_a_le_required"],
    [contractedExercise("contract-bad-viens-de-le", "Je viens du cinéma.", "cinéma", "de"), "Je viens de le cinéma.", "contracted_de_le_required"],
    [contractedExercise("contract-bad-vais-au-maison", "Je vais à la maison.", "maison", "a"), "Je vais au maison.", "contracted_no_contraction_with_la"],
    [contractedExercise("contract-bad-viens-du-maison", "Je viens de la maison.", "maison", "de"), "Je viens du maison.", "contracted_no_contraction_with_la"]
  ].forEach(([exercise, answer, tag]) => {
    const validation = validateFrenchResponse(exercise, answer, grammarDatabase, progressStore);
    tests.push(assert(
      `contracted-forms: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "contracted-forms: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      contractedExercise("contract-empty", "Je vais au cinéma.", "cinéma", "a"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  console.table(tests);
  return tests;
}

function normalizeErTarget(pronoun) {
  return {
    je: "je parle",
    tu: "tu parles",
    il: "il parle",
    nous: "nous parlons",
    vous: "vous parlez",
    ils: "ils parlent"
  }[pronoun];
}

window.runValidatorTests = runValidatorTests;
