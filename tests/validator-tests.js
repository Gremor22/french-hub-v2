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

  // noun-plurals validation tests
  const pluralExercise = (id, expectedAnswer, pluralNoun, pluralArticle) => ({
    id,
    moduleId: "noun-plurals",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["noun-plurals"],
    grammarTargets: ["plural_regular_s"],
    pluralNoun,
    pluralArticle,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["plural_wrong_article"]
  });
  [
    [pluralExercise("plural-des-cafes", "des cafés", "cafés", "des"), "des cafés"],
    [pluralExercise("plural-des-livres", "des livres", "livres", "des"), "des livres"],
    [pluralExercise("plural-des-voitures", "des voitures", "voitures", "des"), "des voitures"],
    [pluralExercise("plural-les-cafes", "les cafés", "cafés", "les"), "les cafés"],
    [pluralExercise("plural-les-voitures", "les voitures", "voitures", "les"), "les voitures"],
    [pluralExercise("plural-les-ecoles", "les écoles", "écoles", "les"), "les écoles"],
    [pluralExercise("plural-jai-livres", "J’ai des livres.", "livres", "des"), "J’ai des livres."],
    [pluralExercise("plural-nous-voitures", "Nous avons des voitures.", "voitures", "des"), "Nous avons des voitures."],
    [pluralExercise("plural-aime-cafes", "J’aime les cafés.", "cafés", "les"), "J’aime les cafés."],
    [pluralExercise("plural-regarde-films", "Elle regarde les films.", "films", "les"), "Elle regarde les films."]
  ].forEach(([exercise, answer]) => {
    tests.push(assert(
      `noun-plurals: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    [pluralExercise("plural-bad-cafe", "des cafés", "cafés", "des"), "des café", "plural_missing_s"],
    [pluralExercise("plural-bad-livre", "des livres", "livres", "des"), "des livre", "plural_missing_s"],
    [pluralExercise("plural-bad-voiture", "des voitures", "voitures", "des"), "des voiture", "plural_missing_s"],
    [pluralExercise("plural-bad-les-voiture", "les voitures", "voitures", "les"), "les voiture", "plural_missing_s"],
    [pluralExercise("plural-bad-le-voitures", "les voitures", "voitures", "les"), "le voitures", "plural_article_number_mismatch"],
    [pluralExercise("plural-bad-la-maisons", "les maisons", "maisons", "les"), "la maisons", "plural_article_number_mismatch"],
    [pluralExercise("plural-bad-un-livres", "des livres", "livres", "des"), "un livres", "plural_article_number_mismatch"],
    [pluralExercise("plural-bad-une-voitures", "des voitures", "voitures", "des"), "une voitures", "plural_article_number_mismatch"],
    [pluralExercise("plural-bad-full-livre", "J’ai des livres.", "livres", "des"), "J’ai des livre.", "plural_missing_s"],
    [pluralExercise("plural-bad-full-voiture", "Nous avons des voitures.", "voitures", "des"), "Nous avons des voiture.", "plural_missing_s"],
    [pluralExercise("plural-bad-full-cafes", "J’aime les cafés.", "cafés", "les"), "J’aime le cafés.", "plural_article_number_mismatch"],
    [pluralExercise("plural-bad-full-film", "Elle regarde les films.", "films", "les"), "Elle regarde les film.", "plural_missing_s"]
  ].forEach(([exercise, answer, tag]) => {
    const validation = validateFrenchResponse(exercise, answer, grammarDatabase, progressStore);
    tests.push(assert(
      `noun-plurals: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "noun-plurals: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      pluralExercise("plural-empty", "des livres", "livres", "des"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  // feminine-adjectives validation tests
  const adjectiveExercise = (id, expectedAnswer, adjectiveMasculine, adjectiveFeminine, subjectGender) => ({
    id,
    moduleId: "feminine-adjectives",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["feminine-adjectives"],
    grammarTargets: ["adjective_gender_agreement"],
    adjectiveMasculine,
    adjectiveFeminine,
    subjectGender,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["adjective_wrong_gender"]
  });
  [
    ["Elle est contente.", "content", "contente", "f"],
    ["Elle est petite.", "petit", "petite", "f"],
    ["Elle est grande.", "grand", "grande", "f"],
    ["Elle est intelligente.", "intelligent", "intelligente", "f"],
    ["Elle est amusante.", "amusant", "amusante", "f"],
    ["Elle est calme.", "calme", "calme", "f"],
    ["Elle est jeune.", "jeune", "jeune", "f"],
    ["Il est content.", "content", "contente", "m"],
    ["Il est petit.", "petit", "petite", "m"],
    ["Il est grand.", "grand", "grande", "m"],
    ["Il est intelligent.", "intelligent", "intelligente", "m"],
    ["Il est amusant.", "amusant", "amusante", "m"],
    ["Il est calme.", "calme", "calme", "m"],
    ["Il est jeune.", "jeune", "jeune", "m"]
  ].forEach(([answer, masculine, feminine, gender], index) => {
    const exercise = adjectiveExercise(`adj-ok-${index}`, answer, masculine, feminine, gender);
    tests.push(assert(
      `feminine-adjectives: akceptuje ${answer}`,
      validateFrenchResponse(exercise, answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["Elle est content.", "Elle est contente.", "content", "contente", "f", "adjective_feminine_missing_e"],
    ["Elle est petit.", "Elle est petite.", "petit", "petite", "f", "adjective_feminine_missing_e"],
    ["Elle est grand.", "Elle est grande.", "grand", "grande", "f", "adjective_feminine_missing_e"],
    ["Elle est intelligent.", "Elle est intelligente.", "intelligent", "intelligente", "f", "adjective_feminine_missing_e"],
    ["Elle est amusant.", "Elle est amusante.", "amusant", "amusante", "f", "adjective_feminine_missing_e"],
    ["Il est contente.", "Il est content.", "content", "contente", "m", "adjective_wrong_gender"],
    ["Il est petite.", "Il est petit.", "petit", "petite", "m", "adjective_wrong_gender"],
    ["Il est grande.", "Il est grand.", "grand", "grande", "m", "adjective_wrong_gender"],
    ["Il est intelligente.", "Il est intelligent.", "intelligent", "intelligente", "m", "adjective_wrong_gender"],
    ["Il est amusante.", "Il est amusant.", "amusant", "amusante", "m", "adjective_wrong_gender"]
  ].forEach(([answer, expected, masculine, feminine, gender, tag], index) => {
    const validation = validateFrenchResponse(
      adjectiveExercise(`adj-bad-${index}`, expected, masculine, feminine, gender),
      answer,
      grammarDatabase,
      progressStore
    );
    tests.push(assert(
      `feminine-adjectives: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "feminine-adjectives: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      adjectiveExercise("adj-empty", "Elle est grande.", "grand", "grande", "f"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  // adjective-position validation tests
  const positionExercise = (id, expectedAnswer) => ({
    id,
    moduleId: "adjective-position",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["adjective-position"],
    grammarTargets: ["adjective_position_wrong_order"],
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["adjective_position_wrong_order"]
  });
  [
    "une voiture rouge",
    "un livre intéressant",
    "une maison calme",
    "une petite voiture",
    "un petit livre",
    "une grande maison",
    "un grand café",
    "J'ai une petite voiture.",
    "J'aime le livre intéressant.",
    "C'est une voiture rouge."
  ].forEach((answer, index) => {
    tests.push(assert(
      `adjective-position: akceptuje ${answer}`,
      validateFrenchResponse(positionExercise(`adj-pos-ok-${index}`, answer), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["une rouge voiture", "une voiture rouge", "adjective_position_after_noun_expected"],
    ["un intéressant livre", "un livre intéressant", "adjective_position_after_noun_expected"],
    ["une calme maison", "une maison calme", "adjective_position_after_noun_expected"],
    ["une voiture petite", "une petite voiture", "adjective_position_before_noun_expected"],
    ["un livre petit", "un petit livre", "adjective_position_before_noun_expected"],
    ["une petit voiture", "une petite voiture", "adjective_position_wrong_agreement"],
    ["un petite livre", "un petit livre", "adjective_position_wrong_agreement"],
    ["J'ai une voiture petite.", "J'ai une petite voiture.", "adjective_position_before_noun_expected"],
    ["C'est une rouge voiture.", "C'est une voiture rouge.", "adjective_position_after_noun_expected"]
  ].forEach(([answer, expected, tag], index) => {
    const validation = validateFrenchResponse(
      positionExercise(`adj-pos-bad-${index}`, expected),
      answer,
      grammarDatabase,
      progressStore
    );
    tests.push(assert(
      `adjective-position: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "adjective-position: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      positionExercise("adj-pos-empty", "une petite voiture"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  // possessives validation tests
  const possessiveExercise = (id, expectedAnswer, owner, noun) => ({
    id,
    moduleId: "possessives",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["possessives"],
    grammarTargets: ["possessive_agrees_with_noun"],
    possessiveOwner: owner,
    possessiveNoun: noun,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["possessive_form_mismatch"]
  });
  [
    ["mon livre", "je", "livre"],
    ["ma voiture", "je", "voiture"],
    ["mes livres", "je", "livres"],
    ["ton café", "tu", "café"],
    ["ta maison", "tu", "maison"],
    ["tes voitures", "tu", "voitures"],
    ["son livre", "elle", "livre"],
    ["sa voiture", "elle", "voiture"],
    ["ses films", "elle", "films"],
    ["notre maison", "nous", "maison"],
    ["nos livres", "nous", "livres"],
    ["votre voiture", "vous", "voiture"],
    ["vos voitures", "vous", "voitures"],
    ["leur maison", "ils", "maison"],
    ["leurs maisons", "ils", "maisons"],
    ["mon école", "je", "école"],
    ["ton école", "tu", "école"],
    ["son école", "elle", "école"],
    ["C'est mon livre.", "je", "livre"],
    ["J'ai ma voiture.", "je", "voiture"],
    ["Nous avons nos livres.", "nous", "livres"],
    ["Ils ont leurs voitures.", "ils", "voitures"]
  ].forEach(([answer, owner, noun], index) => {
    tests.push(assert(
      `possessives: akceptuje ${answer}`,
      validateFrenchResponse(possessiveExercise(`poss-ok-${index}`, answer, owner, noun), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["ma livre", "mon livre", "je", "livre", "possessive_wrong_gender"],
    ["mon voiture", "ma voiture", "je", "voiture", "possessive_wrong_gender"],
    ["mon livres", "mes livres", "je", "livres", "possessive_wrong_number"],
    ["mes livre", "mon livre", "je", "livre", "possessive_wrong_number"],
    ["ta café", "ton café", "tu", "café", "possessive_wrong_gender"],
    ["ton maison", "ta maison", "tu", "maison", "possessive_wrong_gender"],
    ["son voiture", "sa voiture", "elle", "voiture", "possessive_wrong_gender"],
    ["sa livre", "son livre", "elle", "livre", "possessive_wrong_gender"],
    ["leur maisons", "leurs maisons", "ils", "maisons", "possessive_wrong_number"],
    ["leurs maison", "leur maison", "ils", "maison", "possessive_wrong_number"],
    ["ma école", "mon école", "je", "école", "possessive_vowel_exception"],
    ["ta école", "ton école", "tu", "école", "possessive_vowel_exception"],
    ["sa école", "son école", "elle", "école", "possessive_vowel_exception"],
    ["J'ai mon voiture.", "J'ai ma voiture.", "je", "voiture", "possessive_wrong_gender"],
    ["Nous avons notre livres.", "Nous avons nos livres.", "nous", "livres", "possessive_wrong_number"],
    ["Ils ont leur voitures.", "Ils ont leurs voitures.", "ils", "voitures", "possessive_wrong_number"]
  ].forEach(([answer, expected, owner, noun, tag], index) => {
    const validation = validateFrenchResponse(
      possessiveExercise(`poss-bad-${index}`, expected, owner, noun),
      answer,
      grammarDatabase,
      progressStore
    );
    tests.push(assert(
      `possessives: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "possessives: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      possessiveExercise("poss-empty", "mon livre", "je", "livre"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  // demonstrative adjective validation tests
  const demonstrativeExercise = (id, expectedAnswer, noun) => ({
    id,
    moduleId: "demonstratives",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["demonstratives"],
    grammarTargets: ["demonstrative_agrees_with_noun"],
    demonstrativeNoun: noun,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["demonstrative_wrong_gender", "demonstrative_wrong_number", "demonstrative_vowel_exception"]
  });
  [
    ["ce livre", "livre"],
    ["ce café", "café"],
    ["ce film", "film"],
    ["cet étudiant", "étudiant"],
    ["cet hôtel", "hôtel"],
    ["cette voiture", "voiture"],
    ["cette maison", "maison"],
    ["cette école", "école"],
    ["ces livres", "livres"],
    ["ces cafés", "cafés"],
    ["ces voitures", "voitures"],
    ["C'est ce livre.", "livre"],
    ["J'aime cette voiture.", "voiture"],
    ["Je regarde ces films.", "films"]
  ].forEach(([answer, noun], index) => {
    tests.push(assert(
      `demonstratives: akceptuje ${answer}`,
      validateFrenchResponse(demonstrativeExercise(`dem-ok-${index}`, answer, noun), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["cette livre", "ce livre", "livre", "demonstrative_wrong_gender"],
    ["cet livre", "ce livre", "livre", "demonstrative_wrong_gender"],
    ["ce étudiant", "cet étudiant", "étudiant", "demonstrative_vowel_exception"],
    ["cette étudiant", "cet étudiant", "étudiant", "demonstrative_vowel_exception"],
    ["ce voiture", "cette voiture", "voiture", "demonstrative_wrong_gender"],
    ["cet voiture", "cette voiture", "voiture", "demonstrative_wrong_gender"],
    ["ces livre", "ce livre", "livre", "demonstrative_wrong_number"],
    ["ce livres", "ces livres", "livres", "demonstrative_wrong_number"],
    ["cette voitures", "ces voitures", "voitures", "demonstrative_wrong_number"],
    ["C'est cette livre.", "C'est ce livre.", "livre", "demonstrative_wrong_gender"],
    ["J'aime ce voiture.", "J'aime cette voiture.", "voiture", "demonstrative_wrong_gender"],
    ["Je regarde ce films.", "Je regarde ces films.", "films", "demonstrative_wrong_number"]
  ].forEach(([answer, expected, noun, tag], index) => {
    const validation = validateFrenchResponse(
      demonstrativeExercise(`dem-bad-${index}`, expected, noun),
      answer,
      grammarDatabase,
      progressStore
    );
    tests.push(assert(
      `demonstratives: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "demonstratives: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(
      demonstrativeExercise("dem-empty", "ce livre", "livre"),
      "",
      grammarDatabase,
      progressStore
    ).correction === null
  ));

  // place preposition validation tests
  const placeExercise = (id, expectedAnswer, expectedExpression) => ({
    id,
    moduleId: "place-prepositions",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["place-prepositions"],
    grammarTargets: ["place_preposition_choice"],
    placeExpectedExpression: expectedExpression,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["place_preposition_wrong_choice", "place_expression_missing_de", "place_sentence_missing_etre"]
  });
  [
    ["Le livre est sur la table.", "sur la table"],
    ["Le livre est sous la table.", "sous la table"],
    ["La voiture est devant la maison.", "devant la maison"],
    ["La voiture est derrière la maison.", "derrière la maison"],
    ["Le café est à côté de l’école.", "à côté de l'école"],
    ["Le parc est près de la gare.", "près de la gare"],
    ["L’école est loin de la maison.", "loin de la maison"],
    ["Je suis chez moi.", "chez moi"],
    ["Tu es chez toi.", "chez toi"],
    ["Nous sommes à la maison.", "à la maison"]
  ].forEach(([answer, expression], index) => {
    tests.push(assert(
      `place-prepositions: akceptuje ${answer}`,
      validateFrenchResponse(placeExercise(`place-ok-${index}`, answer, expression), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["Le livre est sous la table.", "Le livre est sur la table.", "sur la table", "place_sur_sous_confusion"],
    ["Le livre est sur la table.", "Le livre est sous la table.", "sous la table", "place_sur_sous_confusion"],
    ["La voiture est devant la maison.", "La voiture est derrière la maison.", "derrière la maison", "place_devant_derriere_confusion"],
    ["La voiture est derrière la maison.", "La voiture est devant la maison.", "devant la maison", "place_devant_derriere_confusion"],
    ["Le café est à côté l’école.", "Le café est à côté de l’école.", "à côté de l'école", "place_expression_missing_de"],
    ["Le café est à côté de école.", "Le café est à côté de l’école.", "à côté de l'école", "place_expression_wrong_de_elision"],
    ["Le parc est près la gare.", "Le parc est près de la gare.", "près de la gare", "place_expression_missing_de"],
    ["L’école est loin la maison.", "L’école est loin de la maison.", "loin de la maison", "place_expression_missing_de"],
    ["Je suis chez maison.", "Je suis chez moi.", "chez moi", "place_chez_error"],
    ["Nous sommes dans la maison.", "Nous sommes à la maison.", "à la maison", "place_preposition_wrong_choice"],
    ["Le livre sur la table.", "Le livre est sur la table.", "sur la table", "place_sentence_missing_etre"]
  ].forEach(([answer, expected, expression, tag], index) => {
    const validation = validateFrenchResponse(placeExercise(`place-bad-${index}`, expected, expression), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `place-prepositions: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "place-prepositions: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(placeExercise("place-empty", "Le livre est sur la table.", "sur la table"), "", grammarDatabase, progressStore).correction === null
  ));

  // country and city preposition validation tests
  const countryCityExercise = (id, expectedAnswer, category, place) => ({
    id,
    moduleId: "countries-cities-prepositions",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["countries-cities-prepositions"],
    grammarTargets: ["country_city_preposition"],
    countryCityCategory: category,
    countryCityPlace: place,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["country_city_preposition_wrong_choice"]
  });
  [
    ["à Paris", "city", "Paris"],
    ["en France", "feminine_country", "France"],
    ["en Pologne", "feminine_country", "Pologne"],
    ["au Canada", "masculine_country", "Canada"],
    ["au Japon", "masculine_country", "Japon"],
    ["aux États-Unis", "plural_country", "États-Unis"],
    ["Je suis à Paris.", "city", "Paris"],
    ["Je suis en France.", "feminine_country", "France"],
    ["Il est au Canada.", "masculine_country", "Canada"],
    ["Elle est aux États-Unis.", "plural_country", "États-Unis"],
    ["Nous habitons en Pologne.", "feminine_country", "Pologne"],
    ["Ils travaillent au Japon.", "masculine_country", "Japon"]
  ].forEach(([answer, category, place], index) => {
    tests.push(assert(
      `countries-cities-prepositions: akceptuje ${answer}`,
      validateFrenchResponse(countryCityExercise(`country-ok-${index}`, answer, category, place), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["en Paris", "à Paris", "city", "Paris", "city_preposition_a_required"],
    ["à France", "en France", "feminine_country", "France", "feminine_country_en_required"],
    ["au France", "en France", "feminine_country", "France", "feminine_country_en_required"],
    ["en Canada", "au Canada", "masculine_country", "Canada", "masculine_country_au_required"],
    ["à Canada", "au Canada", "masculine_country", "Canada", "masculine_country_au_required"],
    ["en États-Unis", "aux États-Unis", "plural_country", "États-Unis", "plural_country_aux_required"],
    ["aux Paris", "à Paris", "city", "Paris", "city_preposition_a_required"],
    ["Je suis en Paris.", "Je suis à Paris.", "city", "Paris", "city_preposition_a_required"],
    ["Je suis à France.", "Je suis en France.", "feminine_country", "France", "feminine_country_en_required"],
    ["Il est en Canada.", "Il est au Canada.", "masculine_country", "Canada", "masculine_country_au_required"],
    ["Elle est en États-Unis.", "Elle est aux États-Unis.", "plural_country", "États-Unis", "plural_country_aux_required"]
  ].forEach(([answer, expected, category, place, tag], index) => {
    const validation = validateFrenchResponse(countryCityExercise(`country-bad-${index}`, expected, category, place), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `countries-cities-prepositions: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "countries-cities-prepositions: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(countryCityExercise("country-empty", "à Paris", "city", "Paris"), "", grammarDatabase, progressStore).correction === null
  ));

  const allerExercise = (id, expectedAnswer, subject) => ({
    id,
    moduleId: "aller",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["aller"],
    grammarTargets: [`aller_present_${subject}`],
    allerSubject: subject,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["aller_wrong_form"]
  });
  [
    ["je vais", "je"], ["tu vas", "tu"], ["il va", "il"], ["elle va", "elle"], ["on va", "on"],
    ["nous allons", "nous"], ["vous allez", "vous"], ["ils vont", "ils"], ["elles vont", "elles"],
    ["Je vais à la maison.", "je"], ["Tu vas à l’école.", "tu"], ["Il va au cinéma.", "il"],
    ["Elle va au parc.", "elle"], ["Nous allons au parc.", "nous"], ["Vous allez au café.", "vous"],
    ["Ils vont aux toilettes.", "ils"]
  ].forEach(([answer, subject], index) => {
    tests.push(assert(
      `aller: akceptuje ${answer}`,
      validateFrenchResponse(allerExercise(`aller-ok-${index}`, answer, subject), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je va", "je vais", "je", "aller_wrong_form"],
    ["je vas", "je vais", "je", "aller_wrong_form"],
    ["tu vais", "tu vas", "tu", "aller_wrong_form"],
    ["tu va", "tu vas", "tu", "aller_wrong_form"],
    ["il vais", "il va", "il", "aller_wrong_form"],
    ["nous vont", "nous allons", "nous", "aller_wrong_form"],
    ["nous allez", "nous allons", "nous", "aller_wrong_form"],
    ["vous allons", "vous allez", "vous", "aller_wrong_form"],
    ["vous vont", "vous allez", "vous", "aller_wrong_form"],
    ["ils va", "ils vont", "ils", "aller_wrong_form"],
    ["elles va", "elles vont", "elles", "aller_wrong_form"],
    ["Je vais maison.", "Je vais à la maison.", "je", "aller_missing_place_preposition"],
    ["Je vais au maison.", "Je vais à la maison.", "je", "aller_wrong_place_contraction"],
    ["Tu vas à le école.", "Tu vas à l’école.", "tu", "aller_wrong_place_contraction"],
    ["Il va à le cinéma.", "Il va au cinéma.", "il", "aller_wrong_place_contraction"],
    ["Ils vont à les toilettes.", "Ils vont aux toilettes.", "ils", "aller_wrong_place_contraction"]
  ].forEach(([answer, expected, subject, tag], index) => {
    const validation = validateFrenchResponse(allerExercise(`aller-bad-${index}`, expected, subject), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `aller: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "aller: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(allerExercise("aller-empty", "je vais", "je"), "", grammarDatabase, progressStore).correction === null
  ));

  const faireExercise = (id, expectedAnswer, subject, object = "", article = "") => ({
    id,
    moduleId: "faire",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["faire"],
    grammarTargets: [`faire_present_${subject}`],
    faireSubject: subject,
    faireObject: object,
    faireArticle: article,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["faire_wrong_form"]
  });
  [
    ["je fais", "je"], ["tu fais", "tu"], ["il fait", "il"], ["elle fait", "elle"], ["on fait", "on"],
    ["nous faisons", "nous"], ["vous faites", "vous"], ["ils font", "ils"], ["elles font", "elles"],
    ["Je fais un exercice.", "je", "exercice", "un"], ["Tu fais un café.", "tu", "café", "un"],
    ["Il fait un film.", "il", "film", "un"], ["Elle fait une photo.", "elle", "photo", "une"],
    ["Nous faisons des exercices.", "nous", "exercices", "des"],
    ["Vous faites un travail.", "vous", "travail", "un"],
    ["Ils font des exercices.", "ils", "exercices", "des"]
  ].forEach(([answer, subject, object, article], index) => {
    tests.push(assert(
      `faire: akceptuje ${answer}`,
      validateFrenchResponse(faireExercise(`faire-ok-${index}`, answer, subject, object, article), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je fait", "je fais", "je", "", "", "faire_wrong_form"],
    ["tu fait", "tu fais", "tu", "", "", "faire_wrong_form"],
    ["il fais", "il fait", "il", "", "", "faire_wrong_form"],
    ["elle fais", "elle fait", "elle", "", "", "faire_wrong_form"],
    ["nous font", "nous faisons", "nous", "", "", "faire_wrong_form"],
    ["nous faites", "nous faisons", "nous", "", "", "faire_wrong_form"],
    ["vous faisez", "vous faites", "vous", "", "", "faire_wrong_form"],
    ["vous faisons", "vous faites", "vous", "", "", "faire_wrong_form"],
    ["ils fait", "ils font", "ils", "", "", "faire_wrong_form"],
    ["elles fait", "elles font", "elles", "", "", "faire_wrong_form"],
    ["Je fais exercice.", "Je fais un exercice.", "je", "exercice", "un", "faire_missing_article"],
    ["Nous faisons exercices.", "Nous faisons des exercices.", "nous", "exercices", "des", "faire_missing_article"],
    ["Il fait une film.", "Il fait un film.", "il", "film", "un", "faire_wrong_article_gender"],
    ["Elle fait un photo.", "Elle fait une photo.", "elle", "photo", "une", "faire_wrong_article_gender"]
  ].forEach(([answer, expected, subject, object, article, tag], index) => {
    const validation = validateFrenchResponse(faireExercise(`faire-bad-${index}`, expected, subject, object, article), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `faire: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "faire: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(faireExercise("faire-empty", "je fais", "je"), "", grammarDatabase, progressStore).correction === null
  ));

  const modalExercise = (id, expectedAnswer, lemma, subject, infinitive = "") => ({
    id,
    moduleId: "modal-verbs",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["modal-verbs"],
    grammarTargets: [`${lemma}_present`, "modal_plus_infinitive"],
    modalLemma: lemma,
    modalSubject: subject,
    modalInfinitive: infinitive,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["modal_wrong_form", `${lemma}_wrong_form`, "modal_infinitive_required"]
  });
  [
    ["je peux", "pouvoir", "je"], ["tu peux", "pouvoir", "tu"], ["il peut", "pouvoir", "il"],
    ["elle peut", "pouvoir", "elle"], ["on peut", "pouvoir", "on"], ["nous pouvons", "pouvoir", "nous"],
    ["vous pouvez", "pouvoir", "vous"], ["ils peuvent", "pouvoir", "ils"], ["elles peuvent", "pouvoir", "elles"],
    ["Je peux parler.", "pouvoir", "je", "parler"], ["Tu peux travailler.", "pouvoir", "tu", "travailler"],
    ["Il peut regarder le film.", "pouvoir", "il", "regarder"], ["Nous pouvons étudier.", "pouvoir", "nous", "étudier"],
    ["Vous pouvez parler français.", "pouvoir", "vous", "parler"], ["Ils peuvent regarder la voiture.", "pouvoir", "ils", "regarder"],
    ["je veux", "vouloir", "je"], ["tu veux", "vouloir", "tu"], ["il veut", "vouloir", "il"],
    ["elle veut", "vouloir", "elle"], ["on veut", "vouloir", "on"], ["nous voulons", "vouloir", "nous"],
    ["vous voulez", "vouloir", "vous"], ["ils veulent", "vouloir", "ils"], ["elles veulent", "vouloir", "elles"],
    ["Je veux parler.", "vouloir", "je", "parler"], ["Tu veux travailler.", "vouloir", "tu", "travailler"],
    ["Elle veut regarder le film.", "vouloir", "elle", "regarder"], ["Nous voulons étudier.", "vouloir", "nous", "étudier"],
    ["Vous voulez parler français.", "vouloir", "vous", "parler"], ["Elles veulent regarder la voiture.", "vouloir", "elles", "regarder"],
    ["je dois", "devoir", "je"], ["tu dois", "devoir", "tu"], ["il doit", "devoir", "il"],
    ["elle doit", "devoir", "elle"], ["on doit", "devoir", "on"], ["nous devons", "devoir", "nous"],
    ["vous devez", "devoir", "vous"], ["ils doivent", "devoir", "ils"], ["elles doivent", "devoir", "elles"],
    ["Je dois travailler.", "devoir", "je", "travailler"], ["Tu dois étudier.", "devoir", "tu", "étudier"],
    ["Il doit parler français.", "devoir", "il", "parler"], ["Nous devons regarder le film.", "devoir", "nous", "regarder"],
    ["Vous devez travailler.", "devoir", "vous", "travailler"], ["Ils doivent étudier.", "devoir", "ils", "étudier"]
  ].forEach(([answer, lemma, subject, infinitive], index) => {
    tests.push(assert(
      `modal-verbs: akceptuje ${answer}`,
      validateFrenchResponse(modalExercise(`modal-ok-${index}`, answer, lemma, subject, infinitive), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je peut", "je peux", "pouvoir", "je", "", "modal_wrong_form"],
    ["tu peut", "tu peux", "pouvoir", "tu", "", "modal_wrong_form"],
    ["il peux", "il peut", "pouvoir", "il", "", "modal_wrong_form"],
    ["nous peuvent", "nous pouvons", "pouvoir", "nous", "", "modal_wrong_form"],
    ["vous pouvons", "vous pouvez", "pouvoir", "vous", "", "modal_wrong_form"],
    ["ils peut", "ils peuvent", "pouvoir", "ils", "", "modal_wrong_form"],
    ["il dois", "il doit", "devoir", "il", "", "modal_wrong_form"],
    ["nous doivent", "nous devons", "devoir", "nous", "", "modal_wrong_form"],
    ["vous devons", "vous devez", "devoir", "vous", "", "modal_wrong_form"],
    ["ils doit", "ils doivent", "devoir", "ils", "", "modal_wrong_form"],
    ["Je peux parle.", "Je peux parler.", "pouvoir", "je", "parler", "modal_infinitive_required"],
    ["je veux parleres", "je veux parler", "vouloir", "je", "parler", "modal_infinitive_required"],
    ["Tu veux travailles.", "Tu veux travailler.", "vouloir", "tu", "travailler", "modal_infinitive_required"],
    ["Il veut regarde le film.", "Il veut regarder le film.", "vouloir", "il", "regarder", "modal_infinitive_required"],
    ["Je dois travaille.", "Je dois travailler.", "devoir", "je", "travailler", "modal_infinitive_required"],
    ["Il doit étudie.", "Il doit étudier.", "devoir", "il", "étudier", "modal_infinitive_required"],
    ["Nous pouvons regardons le film.", "Nous pouvons regarder le film.", "pouvoir", "nous", "regarder", "modal_infinitive_required"],
    ["Vous voulez parlez français.", "Vous voulez parler français.", "vouloir", "vous", "parler", "modal_infinitive_required"]
  ].forEach(([answer, expected, lemma, subject, infinitive, tag], index) => {
    const validation = validateFrenchResponse(modalExercise(`modal-bad-${index}`, expected, lemma, subject, infinitive), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `modal-verbs: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "modal-verbs: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(modalExercise("modal-empty", "Je peux parler.", "pouvoir", "je", "parler"), "", grammarDatabase, progressStore).correction === null
  ));

  const reflexiveExercise = (id, expectedAnswer, verb, subject) => ({
    id,
    moduleId: "reflexive-verbs",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["reflexive-verbs"],
    grammarTargets: [`reflexive_${verb}_present`, "reflexive_pronoun_subject_agreement"],
    reflexiveVerb: verb,
    reflexiveSubject: subject,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["reflexive_pronoun_wrong", "reflexive_elision_missing", "reflexive_wrong_verb_form"]
  });
  [
    ["je me lave", "laver", "je"], ["tu te laves", "laver", "tu"], ["il se lave", "laver", "il"],
    ["elle se lave", "laver", "elle"], ["on se lave", "laver", "on"], ["nous nous lavons", "laver", "nous"],
    ["vous vous lavez", "laver", "vous"], ["ils se lavent", "laver", "ils"], ["elles se lavent", "laver", "elles"],
    ["je me couche", "coucher", "je"], ["tu te couches", "coucher", "tu"], ["il se couche", "coucher", "il"],
    ["nous nous couchons", "coucher", "nous"], ["vous vous couchez", "coucher", "vous"], ["ils se couchent", "coucher", "ils"],
    ["je me lève", "lever", "je"], ["tu te lèves", "lever", "tu"], ["il se lève", "lever", "il"],
    ["nous nous levons", "lever", "nous"], ["vous vous levez", "lever", "vous"], ["ils se lèvent", "lever", "ils"],
    ["je m'appelle", "appeler", "je"], ["tu t'appelles", "appeler", "tu"], ["il s'appelle", "appeler", "il"],
    ["elle s'appelle", "appeler", "elle"], ["nous nous appelons", "appeler", "nous"], ["vous vous appelez", "appeler", "vous"], ["ils s'appellent", "appeler", "ils"],
    ["Je me lave.", "laver", "je"], ["Tu te laves.", "laver", "tu"],
    ["Je m'appelle Damian.", "appeler", "je"], ["Il s'appelle Paul.", "appeler", "il"]
  ].forEach(([answer, verb, subject], index) => {
    tests.push(assert(
      `reflexive-verbs: akceptuje ${answer}`,
      validateFrenchResponse(reflexiveExercise(`reflexive-ok-${index}`, answer, verb, subject), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je se lave", "je me lave", "laver", "je", "reflexive_pronoun_wrong"],
    ["je te lave", "je me lave", "laver", "je", "reflexive_pronoun_wrong"],
    ["tu me laves", "tu te laves", "laver", "tu", "reflexive_pronoun_wrong"],
    ["tu se laves", "tu te laves", "laver", "tu", "reflexive_pronoun_wrong"],
    ["il me lave", "il se lave", "laver", "il", "reflexive_pronoun_wrong"],
    ["il te lave", "il se lave", "laver", "il", "reflexive_pronoun_wrong"],
    ["nous se lavons", "nous nous lavons", "laver", "nous", "reflexive_pronoun_wrong"],
    ["vous se lavez", "vous vous lavez", "laver", "vous", "reflexive_pronoun_wrong"],
    ["ils nous lavent", "ils se lavent", "laver", "ils", "reflexive_pronoun_wrong"],
    ["je me laver", "je me lave", "laver", "je", "reflexive_infinitive_used"],
    ["tu te laver", "tu te laves", "laver", "tu", "reflexive_infinitive_used"],
    ["il se laver", "il se lave", "laver", "il", "reflexive_infinitive_used"],
    ["nous nous lave", "nous nous lavons", "laver", "nous", "reflexive_wrong_verb_form"],
    ["vous vous lavons", "vous vous lavez", "laver", "vous", "reflexive_wrong_verb_form"],
    ["ils se lave", "ils se lavent", "laver", "ils", "reflexive_wrong_verb_form"],
    ["je me appelle", "je m'appelle", "appeler", "je", "reflexive_elision_missing"],
    ["je m'appeler", "je m'appelle", "appeler", "je", "reflexive_infinitive_used"],
    ["tu t'appelle", "tu t'appelles", "appeler", "tu", "reflexive_wrong_verb_form"],
    ["il s'appelles", "il s'appelle", "appeler", "il", "reflexive_wrong_verb_form"],
    ["nous nous appellons", "nous nous appelons", "appeler", "nous", "reflexive_appeler_spelling_error"],
    ["vous vous appellez", "vous vous appelez", "appeler", "vous", "reflexive_appeler_spelling_error"]
  ].forEach(([answer, expected, verb, subject, tag], index) => {
    const validation = validateFrenchResponse(reflexiveExercise(`reflexive-bad-${index}`, expected, verb, subject), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `reflexive-verbs: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "reflexive-verbs: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(reflexiveExercise("reflexive-empty", "Je me lave.", "laver", "je"), "", grammarDatabase, progressStore).correction === null
  ));

  const progressiveExercise = (id, expectedAnswer, subject, infinitive) => ({
    id,
    moduleId: "present-progressive",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["present-progressive"],
    grammarTargets: ["present_progressive_etre_en_train_de", "present_progressive_infinitive_after_de"],
    progressiveSubject: subject,
    progressiveInfinitive: infinitive,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["present_progressive_wrong_etre", "present_progressive_missing_de", "present_progressive_infinitive_required", "present_progressive_de_elision_required"]
  });
  [
    ["je suis en train de parler", "je", "parler"],
    ["tu es en train de travailler", "tu", "travailler"],
    ["il est en train de regarder le film", "il", "regarder"],
    ["elle est en train d'étudier", "elle", "étudier"],
    ["on est en train d'étudier", "on", "étudier"],
    ["nous sommes en train de parler français", "nous", "parler"],
    ["vous êtes en train de regarder la voiture", "vous", "regarder"],
    ["ils sont en train de travailler", "ils", "travailler"],
    ["elles sont en train d'étudier", "elles", "étudier"],
    ["Je suis en train de parler.", "je", "parler"],
    ["Elle est en train d'étudier.", "elle", "étudier"],
    ["Nous sommes en train de parler français.", "nous", "parler"]
  ].forEach(([answer, subject, infinitive], index) => {
    tests.push(assert(
      `present-progressive: akceptuje ${answer}`,
      validateFrenchResponse(progressiveExercise(`progressive-ok-${index}`, answer, subject, infinitive), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je suis en train parler", "je suis en train de parler", "je", "parler", "present_progressive_missing_de"],
    ["je suis en train de parle", "je suis en train de parler", "je", "parler", "present_progressive_infinitive_required"],
    ["tu suis en train de parler", "tu es en train de parler", "tu", "parler", "present_progressive_wrong_etre"],
    ["tu es en train de travailles", "tu es en train de travailler", "tu", "travailler", "present_progressive_infinitive_required"],
    ["il est en train regarder le film", "il est en train de regarder le film", "il", "regarder", "present_progressive_missing_de"],
    ["elle est en train de étudier", "elle est en train d'étudier", "elle", "étudier", "present_progressive_de_elision_required"],
    ["nous sommes en train de parlons", "nous sommes en train de parler", "nous", "parler", "present_progressive_infinitive_required"],
    ["vous êtes en train de regardez la voiture", "vous êtes en train de regarder la voiture", "vous", "regarder", "present_progressive_infinitive_required"],
    ["ils sont en train de travaillent", "ils sont en train de travailler", "ils", "travailler", "present_progressive_infinitive_required"],
    ["je es en train de parler", "je suis en train de parler", "je", "parler", "present_progressive_wrong_etre"],
    ["nous sont en train de parler", "nous sommes en train de parler", "nous", "parler", "present_progressive_wrong_etre"],
    ["il est en train d'regarder", "il est en train de regarder", "il", "regarder", "present_progressive_wrong_elision"]
  ].forEach(([answer, expected, subject, infinitive, tag], index) => {
    const validation = validateFrenchResponse(progressiveExercise(`progressive-bad-${index}`, expected, subject, infinitive), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `present-progressive: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "present-progressive: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(progressiveExercise("progressive-empty", "Je suis en train de parler.", "je", "parler"), "", grammarDatabase, progressStore).correction === null
  ));

  const futurProcheExercise = (id, expectedAnswer, subject, infinitive) => ({
    id,
    moduleId: "futur-proche",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["futur-proche"],
    grammarTargets: ["futur_proche_aller_plus_infinitive", "futur_proche_infinitive_after_aller"],
    futureSubject: subject,
    futureInfinitive: infinitive,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["futur_proche_wrong_aller", "futur_proche_infinitive_required", "futur_proche_aller_subject_mismatch"]
  });
  [
    ["je vais parler", "je", "parler"],
    ["tu vas travailler", "tu", "travailler"],
    ["il va regarder le film", "il", "regarder"],
    ["elle va étudier", "elle", "étudier"],
    ["on va étudier", "on", "étudier"],
    ["nous allons parler français", "nous", "parler"],
    ["vous allez regarder la voiture", "vous", "regarder"],
    ["ils vont travailler", "ils", "travailler"],
    ["elles vont étudier", "elles", "étudier"],
    ["Je vais parler.", "je", "parler"],
    ["Elle va étudier.", "elle", "étudier"],
    ["Nous allons parler français.", "nous", "parler"]
  ].forEach(([answer, subject, infinitive], index) => {
    tests.push(assert(
      `futur-proche: akceptuje ${answer}`,
      validateFrenchResponse(futurProcheExercise(`future-ok-${index}`, answer, subject, infinitive), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je va parler", "je vais parler", "je", "parler", "futur_proche_wrong_aller"],
    ["je vas parler", "je vais parler", "je", "parler", "futur_proche_wrong_aller"],
    ["tu vais travailler", "tu vas travailler", "tu", "travailler", "futur_proche_wrong_aller"],
    ["tu va travailler", "tu vas travailler", "tu", "travailler", "futur_proche_wrong_aller"],
    ["il vais regarder le film", "il va regarder le film", "il", "regarder", "futur_proche_wrong_aller"],
    ["elle vais étudier", "elle va étudier", "elle", "étudier", "futur_proche_wrong_aller"],
    ["nous vont parler français", "nous allons parler français", "nous", "parler", "futur_proche_wrong_aller"],
    ["nous allez parler français", "nous allons parler français", "nous", "parler", "futur_proche_wrong_aller"],
    ["vous allons regarder la voiture", "vous allez regarder la voiture", "vous", "regarder", "futur_proche_wrong_aller"],
    ["vous vont regarder la voiture", "vous allez regarder la voiture", "vous", "regarder", "futur_proche_wrong_aller"],
    ["ils va travailler", "ils vont travailler", "ils", "travailler", "futur_proche_wrong_aller"],
    ["elles va étudier", "elles vont étudier", "elles", "étudier", "futur_proche_wrong_aller"],
    ["je vais parle", "je vais parler", "je", "parler", "futur_proche_infinitive_required"],
    ["tu vas travailles", "tu vas travailler", "tu", "travailler", "futur_proche_infinitive_required"],
    ["il va regarde le film", "il va regarder le film", "il", "regarder", "futur_proche_infinitive_required"],
    ["elle va étudie", "elle va étudier", "elle", "étudier", "futur_proche_infinitive_required"],
    ["nous allons parlons français", "nous allons parler français", "nous", "parler", "futur_proche_infinitive_required"],
    ["vous allez regardez la voiture", "vous allez regarder la voiture", "vous", "regarder", "futur_proche_infinitive_required"],
    ["ils vont travaillent", "ils vont travailler", "ils", "travailler", "futur_proche_infinitive_required"]
  ].forEach(([answer, expected, subject, infinitive, tag], index) => {
    const validation = validateFrenchResponse(futurProcheExercise(`future-bad-${index}`, expected, subject, infinitive), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `futur-proche: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "futur-proche: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(futurProcheExercise("future-empty", "Je vais parler.", "je", "parler"), "", grammarDatabase, progressStore).correction === null
  ));

  const passeRecentExercise = (id, expectedAnswer, subject, infinitive) => ({
    id,
    moduleId: "passe-recent",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["passe-recent"],
    grammarTargets: ["passe_recent_venir_de_infinitive", "passe_recent_infinitive_after_de"],
    recentSubject: subject,
    recentInfinitive: infinitive,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["passe_recent_wrong_venir", "passe_recent_missing_de", "passe_recent_infinitive_required", "passe_recent_de_elision_required"]
  });
  [
    ["je viens de parler", "je", "parler"],
    ["tu viens de travailler", "tu", "travailler"],
    ["il vient de regarder le film", "il", "regarder"],
    ["elle vient d'étudier", "elle", "étudier"],
    ["on vient d'étudier", "on", "étudier"],
    ["nous venons de parler français", "nous", "parler"],
    ["vous venez de regarder la voiture", "vous", "regarder"],
    ["ils viennent de travailler", "ils", "travailler"],
    ["elles viennent d'étudier", "elles", "étudier"],
    ["Je viens de parler.", "je", "parler"],
    ["Elle vient d'étudier.", "elle", "étudier"],
    ["Nous venons de parler français.", "nous", "parler"]
  ].forEach(([answer, subject, infinitive], index) => {
    tests.push(assert(
      `passe-recent: akceptuje ${answer}`,
      validateFrenchResponse(passeRecentExercise(`recent-ok-${index}`, answer, subject, infinitive), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je vient de parler", "je viens de parler", "je", "parler", "passe_recent_wrong_venir"],
    ["je viens parler", "je viens de parler", "je", "parler", "passe_recent_missing_de"],
    ["je viens de parle", "je viens de parler", "je", "parler", "passe_recent_infinitive_required"],
    ["tu vient de travailler", "tu viens de travailler", "tu", "travailler", "passe_recent_wrong_venir"],
    ["tu viens de travailles", "tu viens de travailler", "tu", "travailler", "passe_recent_infinitive_required"],
    ["il viens de regarder le film", "il vient de regarder le film", "il", "regarder", "passe_recent_wrong_venir"],
    ["il vient regarder le film", "il vient de regarder le film", "il", "regarder", "passe_recent_missing_de"],
    ["il vient de regarde le film", "il vient de regarder le film", "il", "regarder", "passe_recent_infinitive_required"],
    ["elle vient de étudier", "elle vient d'étudier", "elle", "étudier", "passe_recent_de_elision_required"],
    ["nous viennent de parler français", "nous venons de parler français", "nous", "parler", "passe_recent_wrong_venir"],
    ["nous venons de parlons français", "nous venons de parler français", "nous", "parler", "passe_recent_infinitive_required"],
    ["vous venez de regardez la voiture", "vous venez de regarder la voiture", "vous", "regarder", "passe_recent_infinitive_required"],
    ["ils vient de travailler", "ils viennent de travailler", "ils", "travailler", "passe_recent_wrong_venir"],
    ["ils viennent de travaillent", "ils viennent de travailler", "ils", "travailler", "passe_recent_infinitive_required"],
    ["il vient d'regarder", "il vient de regarder", "il", "regarder", "passe_recent_wrong_elision"]
  ].forEach(([answer, expected, subject, infinitive, tag], index) => {
    const validation = validateFrenchResponse(passeRecentExercise(`recent-bad-${index}`, expected, subject, infinitive), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `passe-recent: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "passe-recent: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(passeRecentExercise("recent-empty", "Je viens de parler.", "je", "parler"), "", grammarDatabase, progressStore).correction === null
  ));

  const imperativeExercise = (id, expectedAnswer, person, verb) => ({
    id,
    moduleId: "imperatif",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["imperatif"],
    grammarTargets: ["imperatif_affirmative_basic", "imperatif_no_subject_pronoun"],
    imperativePerson: person,
    imperativeVerb: verb,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["imperative_wrong_form", "imperative_subject_pronoun_used", "imperative_er_tu_s_not_dropped", "imperative_irregular_wrong_form"]
  });
  [
    ["parle", "tu", "parler"],
    ["parlons", "nous", "parler"],
    ["parlez", "vous", "parler"],
    ["parle français", "tu", "parler"],
    ["regardez le film", "vous", "regarder"],
    ["regarde la voiture", "tu", "regarder"],
    ["regardons le film", "nous", "regarder"],
    ["travaille", "tu", "travailler"],
    ["travaillons", "nous", "travailler"],
    ["travaillez", "vous", "travailler"],
    ["étudie", "tu", "étudier"],
    ["étudions", "nous", "étudier"],
    ["étudiez", "vous", "étudier"],
    ["va", "tu", "aller"],
    ["allons", "nous", "aller"],
    ["allez", "vous", "aller"],
    ["va à la maison", "tu", "aller"],
    ["allez au café", "vous", "aller"],
    ["allons au parc", "nous", "aller"],
    ["fais", "tu", "faire"],
    ["faisons", "nous", "faire"],
    ["faites", "vous", "faire"],
    ["fais un exercice", "tu", "faire"],
    ["faites une photo", "vous", "faire"],
    ["faisons des exercices", "nous", "faire"],
    ["sois", "tu", "être"],
    ["soyons", "nous", "être"],
    ["soyez", "vous", "être"],
    ["soyez calme", "vous", "être"],
    ["sois content", "tu", "être"],
    ["aie", "tu", "avoir"],
    ["ayons", "nous", "avoir"],
    ["ayez", "vous", "avoir"],
    ["Parle français !", "tu", "parler"],
    ["Regardez le film.", "vous", "regarder"],
    ["Va à la maison !", "tu", "aller"],
    ["Fais un exercice.", "tu", "faire"]
  ].forEach(([answer, person, verb], index) => {
    tests.push(assert(
      `imperatif: akceptuje ${answer}`,
      validateFrenchResponse(imperativeExercise(`imperative-ok-${index}`, answer, person, verb), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["tu parle", "parle", "tu", "parler", "imperative_subject_pronoun_used"],
    ["tu parles", "parle", "tu", "parler", "imperative_subject_pronoun_used"],
    ["parles", "parle", "tu", "parler", "imperative_er_tu_s_not_dropped"],
    ["vous regardez", "regardez", "vous", "regarder", "imperative_subject_pronoun_used"],
    ["nous travaillons", "travaillons", "nous", "travailler", "imperative_subject_pronoun_used"],
    ["travailles", "travaille", "tu", "travailler", "imperative_er_tu_s_not_dropped"],
    ["regardes", "regarde", "tu", "regarder", "imperative_er_tu_s_not_dropped"],
    ["étudies", "étudie", "tu", "étudier", "imperative_er_tu_s_not_dropped"],
    ["vas", "va", "tu", "aller", "imperative_aller_wrong_form"],
    ["vas à la maison", "va à la maison", "tu", "aller", "imperative_aller_wrong_form"],
    ["tu vas à la maison", "va à la maison", "tu", "aller", "imperative_subject_pronoun_used"],
    ["faisez", "faites", "vous", "faire", "imperative_faire_wrong_form"],
    ["vous faites", "faites", "vous", "faire", "imperative_subject_pronoun_used"],
    ["soisons", "soyons", "nous", "être", "imperative_etre_wrong_form"],
    ["soyezes", "soyez", "vous", "être", "imperative_etre_wrong_form"],
    ["aies", "aie", "tu", "avoir", "imperative_avoir_wrong_form"],
    ["ayes", "ayez", "vous", "avoir", "imperative_avoir_wrong_form"],
    ["avez", "ayez", "vous", "avoir", "imperative_avoir_wrong_form"],
    ["va maison", "va à la maison", "tu", "aller", "imperative_wrong_place_contraction"],
    ["allez à le café", "allez au café", "vous", "aller", "imperative_wrong_place_contraction"],
    ["fais exercice", "fais un exercice", "tu", "faire", "imperative_missing_article"],
    ["faites photo", "faites une photo", "vous", "faire", "imperative_missing_article"]
  ].forEach(([answer, expected, person, verb, tag], index) => {
    const validation = validateFrenchResponse(imperativeExercise(`imperative-bad-${index}`, expected, person, verb), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `imperatif: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "imperatif: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(imperativeExercise("imperative-empty", "Parle français !", "tu", "parler"), "", grammarDatabase, progressStore).correction === null
  ));

  const passeComposeExercise = (id, expectedAnswer, subject, verb) => ({
    id,
    moduleId: "passe-compose",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["passe-compose"],
    grammarTargets: ["passe_compose_avoir_auxiliary", "passe_compose_regular_er_participle"],
    compoundSubject: subject,
    compoundVerb: verb,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["passe_compose_wrong_avoir", "passe_compose_participle_required", "passe_compose_regular_er_participle_error", "passe_compose_wrong_auxiliary_etre"]
  });
  [
    ["j’ai parlé", "je", "parler"],
    ["tu as travaillé", "tu", "travailler"],
    ["il a regardé le film", "il", "regarder"],
    ["elle a étudié", "elle", "étudier"],
    ["on a étudié", "on", "étudier"],
    ["nous avons parlé français", "nous", "parler"],
    ["vous avez regardé la voiture", "vous", "regarder"],
    ["ils ont travaillé", "ils", "travailler"],
    ["elles ont étudié", "elles", "étudier"],
    ["j’ai aimé le café", "je", "aimer"],
    ["J’ai parlé.", "je", "parler"],
    ["Elle a étudié.", "elle", "étudier"],
    ["Nous avons parlé français.", "nous", "parler"]
  ].forEach(([answer, subject, verb], index) => {
    tests.push(assert(
      `passe-compose: akceptuje ${answer}`,
      validateFrenchResponse(passeComposeExercise(`pc-ok-${index}`, answer, subject, verb), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je parlé", "J’ai parlé.", "je", "parler", "passe_compose_missing_auxiliary"],
    ["j’ai parle", "J’ai parlé.", "je", "parler", "passe_compose_participle_required"],
    ["j’ai parles", "J’ai parlé.", "je", "parler", "passe_compose_participle_required"],
    ["tu a travaillé", "Tu as travaillé.", "tu", "travailler", "passe_compose_wrong_avoir"],
    ["tu as travailles", "Tu as travaillé.", "tu", "travailler", "passe_compose_participle_required"],
    ["il as regardé le film", "Il a regardé le film.", "il", "regarder", "passe_compose_wrong_avoir"],
    ["il a regarde le film", "Il a regardé le film.", "il", "regarder", "passe_compose_participle_required"],
    ["elle a étudie", "Elle a étudié.", "elle", "étudier", "passe_compose_participle_required"],
    ["nous avons parlons français", "Nous avons parlé français.", "nous", "parler", "passe_compose_participle_required"],
    ["vous avez regardez la voiture", "Vous avez regardé la voiture.", "vous", "regarder", "passe_compose_participle_required"],
    ["ils ont travaillent", "Ils ont travaillé.", "ils", "travailler", "passe_compose_participle_required"],
    ["ils a travaillé", "Ils ont travaillé.", "ils", "travailler", "passe_compose_wrong_avoir"],
    ["je suis parlé", "J’ai parlé.", "je", "parler", "passe_compose_wrong_auxiliary_etre"],
    ["je ai parlé", "J’ai parlé.", "je", "parler", "passe_compose_je_ai_elision"],
    ["j’ai travailler", "J’ai parlé.", "je", "parler", "passe_compose_participle_required"],
    ["nous avons travailler", "Nous avons parlé français.", "nous", "parler", "passe_compose_participle_required"],
    ["il a regardé film", "Il a regardé le film.", "il", "regarder", "passe_compose_missing_article"]
  ].forEach(([answer, expected, subject, verb, tag], index) => {
    const validation = validateFrenchResponse(passeComposeExercise(`pc-bad-${index}`, expected, subject, verb), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `passe-compose: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "passe-compose: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(passeComposeExercise("pc-empty", "J’ai parlé.", "je", "parler"), "", grammarDatabase, progressStore).correction === null
  ));

  const imparfaitExercise = (id, expectedAnswer, subject, verb) => ({
    id,
    moduleId: "imparfait",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["imparfait"],
    grammarTargets: ["imparfait_regular_endings"],
    imparfaitSubject: subject,
    imparfaitVerb: verb,
    expectedAnswer,
    correctAnswer: expectedAnswer,
    acceptedAnswers: [expectedAnswer],
    errorTags: ["imparfait_wrong_ending", "imparfait_subject_ending_mismatch", "imparfait_present_used", "imparfait_etre_irregular_error"]
  });
  [
    ["je parlais français", "je", "parler"],
    ["tu travaillais", "tu", "travailler"],
    ["il regardait le film", "il", "regarder"],
    ["elle étudiait", "elle", "étudier"],
    ["on travaillait", "on", "travailler"],
    ["nous parlions français", "nous", "parler"],
    ["vous regardiez la voiture", "vous", "regarder"],
    ["ils travaillaient", "ils", "travailler"],
    ["elles étudiaient", "elles", "étudier"],
    ["j’étais", "je", "être"],
    ["tu étais", "tu", "être"],
    ["il était", "il", "être"],
    ["elle était", "elle", "être"],
    ["nous étions", "nous", "être"],
    ["vous étiez", "vous", "être"],
    ["ils étaient", "ils", "être"],
    ["elles étaient", "elles", "être"],
    ["j’étais étudiant", "je", "être"],
    ["elle était contente", "elle", "être"],
    ["vous étiez calmes", "vous", "être"],
    ["j’avais", "je", "avoir"],
    ["tu avais", "tu", "avoir"],
    ["il avait", "il", "avoir"],
    ["nous avions", "nous", "avoir"],
    ["vous aviez", "vous", "avoir"],
    ["ils avaient", "ils", "avoir"],
    ["j’avais un livre", "je", "avoir"],
    ["nous avions une voiture", "nous", "avoir"],
    ["je faisais", "je", "faire"],
    ["tu faisais", "tu", "faire"],
    ["il faisait", "il", "faire"],
    ["nous faisions", "nous", "faire"],
    ["vous faisiez", "vous", "faire"],
    ["ils faisaient", "ils", "faire"],
    ["ils faisaient un exercice", "ils", "faire"],
    ["Je parlais français.", "je", "parler"],
    ["J’étais étudiant.", "je", "être"],
    ["Nous avions une voiture.", "nous", "avoir"]
  ].forEach(([answer, subject, verb], index) => {
    tests.push(assert(
      `imparfait: akceptuje ${answer}`,
      validateFrenchResponse(imparfaitExercise(`imparfait-ok-${index}`, answer, subject, verb), answer, grammarDatabase, progressStore).status === "correct"
    ));
  });
  [
    ["je parlait", "Je parlais français.", "je", "parler", "imparfait_subject_ending_mismatch"],
    ["tu parlait", "Tu parlais.", "tu", "parler", "imparfait_subject_ending_mismatch"],
    ["il parlais", "Il parlait.", "il", "parler", "imparfait_subject_ending_mismatch"],
    ["elle étudiais", "Elle étudiait.", "elle", "étudier", "imparfait_subject_ending_mismatch"],
    ["nous parlons", "Nous parlions français.", "nous", "parler", "imparfait_present_used"],
    ["nous parlion", "Nous parlions français.", "nous", "parler", "imparfait_wrong_ending"],
    ["vous regardez", "Vous regardiez la voiture.", "vous", "regarder", "imparfait_present_used"],
    ["vous regardais", "Vous regardiez la voiture.", "vous", "regarder", "imparfait_subject_ending_mismatch"],
    ["ils travaillait", "Ils travaillaient.", "ils", "travailler", "imparfait_subject_ending_mismatch"],
    ["elles étudiait", "Elles étudiaient.", "elles", "étudier", "imparfait_subject_ending_mismatch"],
    ["je étais", "J’étais étudiant.", "je", "être", "imparfait_je_elision_error"],
    ["j’était", "J’étais étudiant.", "je", "être", "imparfait_etre_irregular_error"],
    ["tu était", "Tu étais.", "tu", "être", "imparfait_etre_irregular_error"],
    ["il étais", "Il était.", "il", "être", "imparfait_etre_irregular_error"],
    ["je avais", "J’avais un livre.", "je", "avoir", "imparfait_je_elision_error"],
    ["il avais", "Il avait.", "il", "avoir", "imparfait_avoir_error"],
    ["nous avons", "Nous avions une voiture.", "nous", "avoir", "imparfait_present_used"],
    ["je faisait", "Je faisais.", "je", "faire", "imparfait_faire_error"],
    ["il faisais", "Il faisait.", "il", "faire", "imparfait_faire_error"],
    ["ils faisait", "Ils faisaient.", "ils", "faire", "imparfait_faire_error"],
    ["ils font", "Ils faisaient un exercice.", "ils", "faire", "imparfait_present_used"]
  ].forEach(([answer, expected, subject, verb, tag], index) => {
    const validation = validateFrenchResponse(imparfaitExercise(`imparfait-bad-${index}`, expected, subject, verb), answer, grammarDatabase, progressStore);
    tests.push(assert(
      `imparfait: odrzuca ${answer} jako ${tag}`,
      validation.status === "wrong" && validation.errorTags.includes(tag)
    ));
  });
  tests.push(assert(
    "imparfait: pusta odpowiedź nie ujawnia korekty",
    validateFrenchResponse(imparfaitExercise("imparfait-empty", "Je parlais français.", "je", "parler"), "", grammarDatabase, progressStore).correction === null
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
