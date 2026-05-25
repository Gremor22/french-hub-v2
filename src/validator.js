import { normalizeAnswer, stripAccents } from "./utils.js";
import { evaluateLexicalItems, getLexicalPolishLabel, grammarTargetsStatus } from "./lexicalSupport.js";

function result(overrides) {
  const status = overrides.status || "wrong";
  return {
    status: "wrong",
    finalStatus: status,
    grammarStatus: status,
    lexicalStatus: "not_checked",
    spellingStatus: "not_checked",
    score: 0,
    messagePl: "Niepoprawna odpowiedź.",
    explanationPl: overrides.messagePl || "Niepoprawna odpowiedź.",
    correction: null,
    errorTags: [],
    errorTag: (overrides.errorTags || [])[0] || null,
    lexicalErrorTag: null,
    warningTags: [],
    structuredDiagnosis: null,
    shouldCountForMastery: false,
    debug: {
      normalizedAnswer: "",
      expectedNormalized: "",
      matchedRule: null,
      matchedError: null
    },
    ...overrides
  };
}

function lexicalDecorations(exercise, userAnswer) {
  const lexical = evaluateLexicalItems(exercise, userAnswer);
  return {
    lexicalStatus: lexical.lexicalStatus,
    spellingStatus: lexical.spellingStatus,
    lexicalErrorTag: lexical.lexicalErrorTag,
    lexicalIssues: lexical.lexicalIssues || []
  };
}

function lexicalAlmostResult(exercise, userAnswer, normalizedAnswer, grammarDatabase) {
  const grammarStatus = grammarTargetsStatus(exercise, userAnswer);
  const lexical = evaluateLexicalItems(exercise, userAnswer);
  if (grammarStatus !== "correct" || !["almost", "wrong"].includes(lexical.lexicalStatus)) return null;
  const issue = lexical.lexicalIssues[0];
  if (!issue) return null;
  const grammarTargetLabel = (exercise.grammarTargets || []).join(", ") || "formę gramatyczną";
  const polishLabel = getLexicalPolishLabel(grammarDatabase?.lexicon, issue.item);
  if (lexical.lexicalStatus === "wrong") {
    return result({
      status: "wrong",
      finalStatus: "wrong",
      grammarStatus: "correct",
      lexicalStatus: "wrong",
      spellingStatus: "not_checked",
      score: 0,
      messagePl: `Gramatyka jest dobra, ale brakuje słowa: ${issue.correctFragment}.`,
      explanationPl: `Dobrze dobrałeś formę „${grammarTargetLabel}”. Brakuje jednak słowa „${issue.correctFragment}”${polishLabel ? `, czyli „${polishLabel}”` : ""}.`,
      correction: exercise.expectedAnswer,
      errorTags: ["missing_lexical_item"],
      errorTag: "missing_lexical_item",
      lexicalErrorTag: issue.item.lexiconId,
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "missing_lexical_item",
        targetGrammar: (exercise.targetGrammar || [exercise.moduleId])[0],
        wrongFragment: issue.wrongFragment,
        correctFragment: issue.correctFragment,
        shortRulePl: "Tu gramatyka jest oddzielona od słownictwa.",
        allowedExplanationPl: `Forma „${grammarTargetLabel}” jest dobra, ale brakuje słowa „${issue.correctFragment}”${polishLabel ? `, czyli „${polishLabel}”` : ""}.`,
        examples: [exercise.expectedAnswer]
      }),
      debug: {
        normalizedAnswer,
        expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
        matchedRule: "lexical-support",
        matchedError: "missing_lexical_item"
      }
    });
  }
  return result({
    status: "almost",
    finalStatus: "almost",
    grammarStatus: "correct",
    lexicalStatus: "almost",
    spellingStatus: "almost",
    score: 0.5,
    messagePl: `Gramatyka jest dobra. Popraw pisownię słowa: ${issue.correctFragment}.`,
    explanationPl: `Dobrze dobrałeś formę „${grammarTargetLabel}”. Problem jest tylko w pisowni słowa „${issue.correctFragment}”.`,
    correction: exercise.expectedAnswer,
    errorTags: ["lexical_spelling"],
    errorTag: "lexical_spelling",
    lexicalErrorTag: issue.item.lexiconId,
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: "lexical_spelling",
      targetGrammar: (exercise.targetGrammar || [exercise.moduleId])[0],
      wrongFragment: issue.wrongFragment,
      correctFragment: issue.correctFragment,
      shortRulePl: "Forma gramatyczna jest poprawna; popraw słowo.",
      allowedExplanationPl: `Dobrze dobrałeś formę „${grammarTargetLabel}”. Problem jest tylko w pisowni słowa „${issue.correctFragment}”.`,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "lexical-support",
      matchedError: "lexical_spelling"
    }
  });
}

function getAcceptedAnswers(exercise) {
  return [exercise.expectedAnswer, ...(exercise.acceptedAnswers || [])].filter(Boolean);
}

function exactMatch(exercise, normalizedAnswer) {
  return getAcceptedAnswers(exercise).some(
    (answer) => normalizeAnswer(answer) === normalizedAnswer
  );
}

function accentOnlyMatch(exercise, normalizedAnswer) {
  const answerWithoutAccents = stripAccents(normalizedAnswer);
  return getAcceptedAnswers(exercise).some((answer) => {
    const expected = normalizeAnswer(answer);
    return expected !== normalizedAnswer && stripAccents(expected) === answerWithoutAccents;
  });
}

function buildDiagnosis(exercise, userAnswer, overrides = {}) {
  const targetGrammar = (exercise.targetGrammar || [exercise.moduleId])[0] || "subject-pronouns";
  return {
    errorType: "wrong_answer",
    targetGrammar,
    wrongFragment: userAnswer,
    correctFragment: exercise.expectedAnswer,
    shortRulePl: exercise.miniRulePl || "Użyj formy podanej w lekcji.",
    allowedExplanationPl: exercise.feedbackWrongPl || `Poprawna odpowiedź to ${exercise.expectedAnswer}.`,
    examples: [exercise.expectedAnswer].filter(Boolean),
    ...overrides
  };
}

function isFillBlankPronounExercise(exercise) {
  const expected = normalizeAnswer(exercise.expectedAnswer);
  return (
    exercise.type === "short_answer" &&
    expected &&
    !expected.includes(" ") &&
    String(exercise.promptPl || "").includes("___")
  );
}

function validateFillBlankScope(exercise, userAnswer, normalizedAnswer) {
  if (!isFillBlankPronounExercise(exercise)) return null;
  const expected = normalizeAnswer(exercise.expectedAnswer);
  if (normalizedAnswer !== expected && normalizedAnswer.split(" ").includes(expected)) {
    const isVerbForm = ["etre", "avoir", "er-verbs-present", "negation-ne-pas"].some((grammar) => (exercise.targetGrammar || []).includes(grammar));
    const isArticle = ["indefinite-articles", "definite-articles", "partitive-articles", "contracted-forms"].some((grammar) =>
      (exercise.targetGrammar || []).includes(grammar)
    );
    const missingPart = isArticle ? "brakujący rodzajnik" : isVerbForm ? "brakującą formę" : "brakujący zaimek";
    return result({
      status: "almost",
      score: 0.5,
      messagePl: `Zdanie jest poprawne, ale w tym ćwiczeniu wpisz tylko ${missingPart}: ${expected}.`,
      correction: exercise.expectedAnswer,
      errorTags: ["answer_scope"],
      shouldCountForMastery: false,
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "answer_scope",
        wrongFragment: userAnswer,
        correctFragment: exercise.expectedAnswer,
        shortRulePl: `W tym ćwiczeniu trzeba wpisać tylko ${missingPart}.`,
        allowedExplanationPl: `Polecenie prosi tylko o lukę. Wpisz tylko ${expected}, bez reszty zdania.`,
        examples: [exercise.expectedAnswer]
      }),
      debug: {
        normalizedAnswer,
        expectedNormalized: expected,
        matchedRule: "answer-scope",
        matchedError: "answer_scope"
      }
    });
  }
  return null;
}

const ETRE_FORMS = {
  je: "suis",
  tu: "es",
  il: "est",
  elle: "est",
  on: "est",
  nous: "sommes",
  vous: "êtes",
  ils: "sont",
  elles: "sont"
};

const AVOIR_FORMS = {
  "j'": "ai",
  "j’ai": "ai",
  je: "ai",
  tu: "as",
  il: "a",
  elle: "a",
  on: "a",
  nous: "avons",
  vous: "avez",
  ils: "ont",
  elles: "ont"
};

const ER_PRESENT_FORMS = {
  parler: {
    je: "parle", tu: "parles", il: "parle", elle: "parle", on: "parle",
    nous: "parlons", vous: "parlez", ils: "parlent", elles: "parlent"
  },
  aimer: {
    "j'": "aime", je: "aime", tu: "aimes", il: "aime", elle: "aime", on: "aime",
    nous: "aimons", vous: "aimez", ils: "aiment", elles: "aiment"
  },
  habiter: {
    "j'": "habite", je: "habite", tu: "habites", il: "habite", elle: "habite", on: "habite",
    nous: "habitons", vous: "habitez", ils: "habitent", elles: "habitent"
  },
  regarder: {
    je: "regarde", tu: "regardes", il: "regarde", elle: "regarde", on: "regarde",
    nous: "regardons", vous: "regardez", ils: "regardent", elles: "regardent"
  },
  travailler: {
    je: "travaille", tu: "travailles", il: "travaille", elle: "travaille", on: "travaille",
    nous: "travaillons", vous: "travaillez", ils: "travaillent", elles: "travaillent"
  },
  "étudier": {
    je: "étudie", tu: "étudies", il: "étudie", elle: "étudie", on: "étudie",
    nous: "étudions", vous: "étudiez", ils: "étudient", elles: "étudient"
  }
};

function getEtreExplanation(pronoun, correctForm) {
  if (pronoun === "je") return "Po je czasownik être ma formę suis. Poprawnie: je suis.";
  if (pronoun === "tu") return "Po tu czasownik être ma formę es. Poprawnie: tu es.";
  if (["il", "elle", "on"].includes(pronoun)) return "Po il, elle i on czasownik être ma formę est.";
  if (pronoun === "nous") return "Po nous czasownik être ma formę sommes.";
  if (pronoun === "vous") return "Po vous czasownik être ma formę êtes.";
  if (["ils", "elles"].includes(pronoun)) return "Po ils i elles czasownik être ma formę sont.";
  return `Po ${pronoun} używamy formy ${correctForm}.`;
}

function diagnoseEtre(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("etre")) return null;
  const expected = normalizeAnswer(exercise.expectedAnswer);
  const tokens = normalizedAnswer.split(" ");
  const pronoun = tokens.find((token) => Object.hasOwn(ETRE_FORMS, token));
  if (!pronoun) return null;

  const userForm = tokens[tokens.indexOf(pronoun) + 1];
  const correctForm = ETRE_FORMS[pronoun];
  const normalizedCorrectForm = normalizeAnswer(correctForm);
  if (!userForm || userForm === normalizedCorrectForm) return null;

  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: exercise.feedbackWrongPl || `Nie. Po ${pronoun} używamy ${correctForm}.`,
    explanationPl: `Dla „${pronoun}” używamy „${correctForm}”, nie „${userForm}”.`,
    correction: exercise.expectedAnswer,
    errorTags: ["wrong_etre_form"],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: "wrong_etre_form",
      targetGrammar: "etre",
      wrongFragment: userForm,
      correctFragment: correctForm,
      shortRulePl: `Dla ${pronoun} używamy formy ${correctForm}.`,
      allowedExplanationPl: getEtreExplanation(pronoun, correctForm),
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: expected,
      matchedRule: "etre-person-form",
      matchedError: "wrong_etre_form"
    }
  });
}

function getAvoirExplanation(pronoun, correctForm) {
  if (pronoun === "je" || pronoun === "j'" || pronoun === "j’ai") return "Przed ai zaimek je skraca się do j’. Poprawnie: j’ai.";
  if (pronoun === "tu") return "Po tu czasownik avoir ma formę as. Poprawnie: tu as.";
  if (["il", "elle", "on"].includes(pronoun)) return "Po il, elle i on czasownik avoir ma formę a.";
  if (pronoun === "nous") return "Po nous czasownik avoir ma formę avons.";
  if (pronoun === "vous") return "Po vous czasownik avoir ma formę avez.";
  if (["ils", "elles"].includes(pronoun)) return "Po ils i elles czasownik avoir ma formę ont.";
  return `Dla tej osoby używamy formy ${correctForm}.`;
}

function diagnoseAvoir(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("avoir")) return null;
  const expected = normalizeAnswer(exercise.expectedAnswer);

  if (normalizedAnswer.includes("je ai")) {
    return result({
      status: "almost",
      score: 0.5,
      messagePl: "Prawie dobrze. Nie piszemy je ai, tylko j’ai.",
      correction: exercise.expectedAnswer,
      errorTags: ["jai_elision_missing"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "jai_elision_missing",
        targetGrammar: "avoir",
        wrongFragment: "je ai",
        correctFragment: "j’ai",
        shortRulePl: "Je przed ai skraca się do j’.",
        allowedExplanationPl: "Przed ai zaimek je skraca się do j’. Poprawnie: j’ai.",
        examples: ["J’ai un café."]
      }),
      debug: {
        normalizedAnswer,
        expectedNormalized: expected,
        matchedRule: "avoir-je-elision",
        matchedError: "jai_elision_missing"
      }
    });
  }

  if (normalizedAnswer.includes("je suis") || normalizedAnswer.includes("j' suis")) {
    return result({
      status: "wrong",
      score: 0,
      messagePl: "Nie. Tu potrzebujesz avoir = mieć, nie être = być.",
      correction: exercise.expectedAnswer,
      errorTags: ["avoir_wrong_form"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "avoir_etre_confusion",
        targetGrammar: "avoir",
        wrongFragment: "suis",
        correctFragment: "ai",
        shortRulePl: "Avoir znaczy mieć. Dla ja mam używamy j’ai.",
        allowedExplanationPl: "Suis znaczy jestem. W tym zdaniu chodzi o mam, więc użyj j’ai.",
        examples: ["J’ai un café."]
      }),
      debug: {
        normalizedAnswer,
        expectedNormalized: expected,
        matchedRule: "avoir-not-etre",
        matchedError: "avoir_wrong_form"
      }
    });
  }

  const tokens = normalizedAnswer.replace(/^j'/, "j' ").split(" ");
  const pronoun = tokens.find((token) => Object.hasOwn(AVOIR_FORMS, token));
  if (!pronoun) {
    if (exercise.phase === "production") {
      return result({
        status: "wrong",
        score: 0,
        messagePl: "Brakuje osoby w zdaniu.",
        correction: exercise.expectedAnswer,
        errorTags: ["missing_subject"],
        structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
          errorType: "missing_subject",
          targetGrammar: "avoir",
          wrongFragment: userAnswer,
          correctFragment: exercise.expectedAnswer,
          shortRulePl: "W prostym zdaniu francuskim zwykle podajemy osobę przed czasownikiem.",
          allowedExplanationPl: `Dodaj osobę i formę avoir. Poprawnie: ${exercise.expectedAnswer}.`,
          examples: [exercise.expectedAnswer]
        }),
        debug: {
          normalizedAnswer,
          expectedNormalized: expected,
          matchedRule: "avoir-missing-subject",
          matchedError: "missing_subject"
        }
      });
    }
    return null;
  }

  const userForm = tokens[tokens.indexOf(pronoun) + 1];
  const correctForm = AVOIR_FORMS[pronoun];
  if (!userForm || userForm === normalizeAnswer(correctForm)) return null;

  return result({
    status: "wrong",
    score: 0,
    messagePl: exercise.feedbackWrongPl || `Nie. Po ${pronoun} używamy ${correctForm}.`,
    correction: exercise.expectedAnswer,
    errorTags: ["avoir_wrong_form"],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: "avoir_wrong_form",
      targetGrammar: "avoir",
      wrongFragment: userForm,
      correctFragment: correctForm,
      shortRulePl: `Dla ${pronoun} używamy formy ${correctForm}.`,
      allowedExplanationPl: getAvoirExplanation(pronoun, correctForm),
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: expected,
      matchedRule: "avoir-person-form",
      matchedError: "avoir_wrong_form"
    }
  });
}

function erExpectedPair(exercise) {
  const infinitive = exercise.verbInfinitive;
  const statedPronoun = normalizeAnswer(exercise.subjectPronoun || "");
  if (infinitive && statedPronoun && ER_PRESENT_FORMS[infinitive]?.[statedPronoun]) {
    return {
      infinitive,
      pronoun: statedPronoun,
      form: ER_PRESENT_FORMS[infinitive][statedPronoun]
    };
  }
  const expected = normalizeAnswer(exercise.expectedAnswer);
  for (const [verb, forms] of Object.entries(ER_PRESENT_FORMS)) {
    for (const [pronoun, form] of Object.entries(forms)) {
      if (expected.startsWith(`${pronoun} ${form}`) || expected.startsWith(`${pronoun}${form}`)) {
        return { infinitive: verb, pronoun, form };
      }
    }
  }
  return null;
}

function erEndingExplanation(pronoun, infinitive, correctForm) {
  const labels = {
    je: "-e",
    "j'": "-e",
    tu: "-es",
    il: "-e",
    elle: "-e",
    on: "-e",
    nous: "-ons",
    vous: "-ez",
    ils: "-ent",
    elles: "-ent"
  };
  return `Dla ${pronoun} regularny czasownik ${infinitive} ma końcówkę ${labels[pronoun] || ""}: ${pronoun === "j'" ? "j’" : pronoun} ${correctForm}.`.replace("j’ ", "j’");
}

function diagnoseErPresent(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("er-verbs-present")) return null;
  const expected = normalizeAnswer(exercise.expectedAnswer);
  const expectedPair = erExpectedPair(exercise);
  if (!expectedPair) return null;

  if ((expectedPair.infinitive === "aimer" && /^je aime(?:\s|$)/u.test(normalizedAnswer)) ||
      (expectedPair.infinitive === "habiter" && /^je habite(?:\s|$)/u.test(normalizedAnswer))) {
    const correctStart = expectedPair.infinitive === "aimer" ? "j’aime" : "j’habite";
    return result({
      status: "almost",
      finalStatus: "almost",
      grammarStatus: "almost",
      ...lexicalDecorations(exercise, userAnswer),
      score: 0.5,
      messagePl: `Prawie dobrze. Przed tym czasownikiem je skraca się do ${correctStart}.`,
      explanationPl: `Przed samogłoską lub h niemym je skraca się do j’. Poprawnie: ${exercise.expectedAnswer}`,
      correction: exercise.expectedAnswer,
      errorTags: ["je_elision_er"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "je_elision_er",
        targetGrammar: "er-verbs-present",
        wrongFragment: expectedPair.infinitive === "aimer" ? "je aime" : "je habite",
        correctFragment: correctStart,
        shortRulePl: "Je skraca się do j’ przed samogłoską lub h niemym.",
        allowedExplanationPl: `Przed tym czasownikiem użyj skróconej formy j’. Poprawnie: ${exercise.expectedAnswer}`,
        examples: [exercise.expectedAnswer]
      }),
      debug: {
        normalizedAnswer,
        expectedNormalized: expected,
        matchedRule: "er-je-elision",
        matchedError: "je_elision_er"
      }
    });
  }

  const expectedForm = normalizeAnswer(expectedPair.form);
  const answerTokens = normalizedAnswer.replace(/^j'/, "j' ").split(" ");
  const enteredForm = exercise.expectedAnswer.includes(" ") || exercise.phase === "production"
    ? answerTokens[1]
    : answerTokens[0];
  if (!enteredForm || enteredForm === expectedForm) return null;

  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: `Nie. Poprawnie: ${exercise.expectedAnswer}`,
    explanationPl: erEndingExplanation(expectedPair.pronoun, expectedPair.infinitive, expectedPair.form),
    correction: exercise.expectedAnswer,
    errorTags: ["er_wrong_ending"],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: "er_wrong_ending",
      targetGrammar: "er-verbs-present",
      wrongFragment: enteredForm,
      correctFragment: expectedPair.form,
      shortRulePl: erEndingExplanation(expectedPair.pronoun, expectedPair.infinitive, expectedPair.form),
      allowedExplanationPl: erEndingExplanation(expectedPair.pronoun, expectedPair.infinitive, expectedPair.form),
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: expected,
      matchedRule: "er-person-ending",
      matchedError: "er_wrong_ending"
    }
  });
}

function negationDiagnosisResult(exercise, userAnswer, normalizedAnswer, errorType, explanationPl, fragments = {}) {
  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: explanationPl,
    explanationPl,
    correction: exercise.expectedAnswer,
    errorTags: [errorType],
    errorTag: errorType,
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType,
      targetGrammar: "negation-ne-pas",
      wrongFragment: fragments.wrongFragment || userAnswer,
      correctFragment: fragments.correctFragment || exercise.expectedAnswer,
      shortRulePl: fragments.shortRulePl || explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "negation-ne-pas",
      matchedError: errorType
    }
  });
}

function diagnoseNegation(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("negation-ne-pas")) return null;
  if (!exercise.negatedVerbForm) return null;

  const expected = normalizeAnswer(exercise.expectedAnswer);
  const verb = normalizeAnswer(exercise.negatedVerbForm);
  const expectsElision = expected.includes(`n'${verb} pas`);
  const expectedFrame = expectsElision ? `n'${verb} pas` : `ne ${verb} pas`;
  const escapedVerb = verb.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const incorrectFullNe = new RegExp(`\\bne\\s+${escapedVerb}\\s+pas\\b`, "u");
  const verbBeforeNegation = /\b(?:parle|parles|parlons|parlez|parlent|travaille|travaillez|suis|sommes|est|a|aime|aimes|habite)\s+ne\s+pas\b/u;

  if (expectsElision && incorrectFullNe.test(normalizedAnswer)) {
    const correctedStart = `n’${exercise.negatedVerbForm}`;
    return negationDiagnosisResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      "ne_elision",
      `Przed „${exercise.negatedVerbForm}” ne skraca się do n’. Użyj ${correctedStart}. Poprawnie: ${exercise.expectedAnswer}`,
      {
        wrongFragment: `ne ${exercise.negatedVerbForm}`,
        correctFragment: correctedStart,
        shortRulePl: "Przed samogłoską lub h niemym ne skraca się do n’."
      }
    );
  }

  const hasNegationPieces = /\bpas\b/u.test(normalizedAnswer) && (/\bne\b/u.test(normalizedAnswer) || normalizedAnswer.includes("n'"));
  const wrongSubjectOrder = /^(?:ne|n')\s*(?:je|tu|il|elle|on|nous|vous|ils|elles)\b/u.test(normalizedAnswer);
  if (
    wrongSubjectOrder ||
    verbBeforeNegation.test(normalizedAnswer) ||
    (hasNegationPieces && !normalizedAnswer.includes(expectedFrame))
  ) {
    const enteredFrame = normalizedAnswer.match(/\b(?:ne\s+\S+(?:\s+\S+)?\s+pas|n'\S+(?:\s+\S+)?\s+pas)\b/u)?.[0] || userAnswer;
    const frameVerbMatch = expectsElision
      ? normalizedAnswer.match(/\bn'([^\s]+)\s+pas\b/u)
      : normalizedAnswer.match(/\bne\s+([^\s]+)\s+pas\b/u);
    if (frameVerbMatch && frameVerbMatch[1] !== verb) {
      return negationDiagnosisResult(
        exercise,
        userAnswer,
        normalizedAnswer,
        "negation_wrong_verb_form",
        `Konstrukcja przecząca jest na miejscu, ale forma czasownika jest błędna. Użyj „${exercise.negatedVerbForm}”. Poprawnie: ${exercise.expectedAnswer}`,
        {
          wrongFragment: frameVerbMatch[1],
          correctFragment: exercise.negatedVerbForm,
          shortRulePl: "W negacji czasownik nadal musi mieć formę pasującą do osoby."
        }
      );
    }
    return negationDiagnosisResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      "negation_wrong_order",
      `Negacja otacza odmieniony czasownik: ne/n’ przed nim, pas po nim. Poprawnie: ${exercise.expectedAnswer}`,
      {
        wrongFragment: enteredFrame,
        correctFragment: expectedFrame,
        shortRulePl: "W podstawowej negacji użyj szyku: osoba + ne/n’ + czasownik + pas + reszta."
      }
    );
  }

  const containsCorrectVerb = normalizedAnswer.includes(verb);
  const hasExpectedMarker = expectsElision
    ? normalizedAnswer.includes(`n'${verb}`)
    : normalizedAnswer.includes(`ne ${verb}`);
  if (containsCorrectVerb && /\bpas\b/u.test(normalizedAnswer) && !hasExpectedMarker) {
    return negationDiagnosisResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      "missing_ne",
      `W standardowym przeczeniu przed czasownikiem dodaj ne lub n’. Poprawnie: ${exercise.expectedAnswer}`,
      { shortRulePl: "Ne lub n’ stoi przed odmienionym czasownikiem." }
    );
  }
  if (hasExpectedMarker && !/\bpas\b/u.test(normalizedAnswer)) {
    return negationDiagnosisResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      "missing_pas",
      `W standardowym przeczeniu po odmienionym czasowniku dodaj pas. Poprawnie: ${exercise.expectedAnswer}`,
      { shortRulePl: "Pas stoi po odmienionym czasowniku." }
    );
  }

  return null;
}

const INDEFINITE_ARTICLE_NOUNS = {
  "café": { gender: "m", number: "singular", article: "un", label: "café" },
  "cafés": { gender: "m", number: "plural", article: "des", label: "cafés" },
  "livre": { gender: "m", number: "singular", article: "un", label: "livre" },
  "livres": { gender: "m", number: "plural", article: "des", label: "livres" },
  "étudiant": { gender: "m", number: "singular", article: "un", label: "étudiant" },
  "étudiants": { gender: "m", number: "plural", article: "des", label: "étudiants" },
  "voiture": { gender: "f", number: "singular", article: "une", label: "voiture" },
  "voitures": { gender: "f", number: "plural", article: "des", label: "voitures" },
  "maison": { gender: "f", number: "singular", article: "une", label: "maison" },
  "maisons": { gender: "f", number: "plural", article: "des", label: "maisons" },
  "étudiante": { gender: "f", number: "singular", article: "une", label: "étudiante" },
  "étudiantes": { gender: "f", number: "plural", article: "des", label: "étudiantes" },
  "film": { gender: "m", number: "singular", article: "un", label: "film" },
  "films": { gender: "m", number: "plural", article: "des", label: "films" },
  "école": { gender: "f", number: "singular", article: "une", label: "école" },
  "écoles": { gender: "f", number: "plural", article: "des", label: "écoles" }
};

function indefiniteArticleNounDetails(exercise, normalizedAnswer) {
  const explicitNoun = normalizeAnswer(exercise.articleNoun || "");
  if (explicitNoun && INDEFINITE_ARTICLE_NOUNS[explicitNoun]) return INDEFINITE_ARTICLE_NOUNS[explicitNoun];
  return Object.entries(INDEFINITE_ARTICLE_NOUNS)
    .sort(([left], [right]) => right.length - left.length)
    .find(([noun]) => new RegExp(`(?:^|\\s)${noun}(?=\\s|$)`, "u").test(normalizedAnswer))?.[1] || null;
}

function indefiniteArticleErrorResult(exercise, userAnswer, normalizedAnswer, noun, errorTags, explanationPl, wrongFragment) {
  const primaryError = errorTags[0];
  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: explanationPl,
    explanationPl,
    correction: exercise.expectedAnswer,
    errorTags,
    errorTag: primaryError,
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[1] || primaryError,
      targetGrammar: "indefinite-articles",
      wrongFragment,
      correctFragment: noun.article,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "indefinite-article",
      matchedError: primaryError
    }
  });
}

function diagnoseIndefiniteArticles(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("indefinite-articles")) return null;
  const noun = indefiniteArticleNounDetails(exercise, normalizedAnswer);
  if (!noun) return null;

  const standaloneArticle = /^(un|une|des)$/u.test(normalizedAnswer) ? normalizedAnswer : null;
  const nounPattern = noun.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const precedingArticle = normalizedAnswer.match(new RegExp(`(?:^|\\s)(un|une|des)\\s+${nounPattern}(?=\\s|$)`, "u"))?.[1] || standaloneArticle;

  if (!precedingArticle && new RegExp(`(?:^|\\s)${nounPattern}(?=\\s|$)`, "u").test(normalizedAnswer)) {
    return indefiniteArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["article_missing"],
      `Przed rzeczownikiem „${noun.label}” potrzebny jest rodzajnik. Poprawnie: ${exercise.expectedAnswer}`,
      ""
    );
  }
  if (!precedingArticle || precedingArticle === noun.article) return null;

  if (noun.number === "plural") {
    return indefiniteArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["article_wrong_number", "article_singular_for_plural"],
      `„${noun.label}” jest w liczbie mnogiej, dlatego użyj „des”, nie „${precedingArticle}”. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  if (precedingArticle === "des") {
    return indefiniteArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["article_wrong_number", "article_des_for_singular"],
      `„${noun.label}” jest w liczbie pojedynczej, dlatego nie używamy tu „des”. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  const specificTag = noun.gender === "f" ? "article_un_for_feminine" : "article_une_for_masculine";
  const genderLabel = noun.gender === "f" ? "żeńskiego" : "męskiego";
  return indefiniteArticleErrorResult(
    exercise,
    userAnswer,
    normalizedAnswer,
    noun,
    ["article_wrong_gender", specificTag],
    `„${noun.label}” jest rodzaju ${genderLabel}, dlatego użyj „${noun.article}”, nie „${precedingArticle}”. Poprawnie: ${exercise.expectedAnswer}`,
    precedingArticle
  );
}

const DEFINITE_ARTICLE_NOUNS = {
  "café": { gender: "m", number: "singular", article: "le", label: "café", vowelStart: false },
  "cafés": { gender: "m", number: "plural", article: "les", label: "cafés", vowelStart: false },
  "livre": { gender: "m", number: "singular", article: "le", label: "livre", vowelStart: false },
  "livres": { gender: "m", number: "plural", article: "les", label: "livres", vowelStart: false },
  "étudiant": { gender: "m", number: "singular", article: "l'", label: "étudiant", vowelStart: true },
  "étudiants": { gender: "m", number: "plural", article: "les", label: "étudiants", vowelStart: false },
  "voiture": { gender: "f", number: "singular", article: "la", label: "voiture", vowelStart: false },
  "voitures": { gender: "f", number: "plural", article: "les", label: "voitures", vowelStart: false },
  "maison": { gender: "f", number: "singular", article: "la", label: "maison", vowelStart: false },
  "maisons": { gender: "f", number: "plural", article: "les", label: "maisons", vowelStart: false },
  "école": { gender: "f", number: "singular", article: "l'", label: "école", vowelStart: true },
  "écoles": { gender: "f", number: "plural", article: "les", label: "écoles", vowelStart: false },
  "film": { gender: "m", number: "singular", article: "le", label: "film", vowelStart: false },
  "films": { gender: "m", number: "plural", article: "les", label: "films", vowelStart: false }
};

function definiteArticleNounDetails(exercise, normalizedAnswer) {
  const explicitNoun = normalizeAnswer(exercise.articleNoun || "");
  if (explicitNoun && DEFINITE_ARTICLE_NOUNS[explicitNoun]) return DEFINITE_ARTICLE_NOUNS[explicitNoun];
  return Object.entries(DEFINITE_ARTICLE_NOUNS)
    .sort(([left], [right]) => right.length - left.length)
    .find(([noun]) => new RegExp(`(?:^|\\s)${noun}(?=\\s|$)`, "u").test(normalizedAnswer))?.[1] || null;
}

function definiteArticleErrorResult(exercise, userAnswer, normalizedAnswer, noun, errorTags, explanationPl, wrongFragment) {
  const primaryError = errorTags[0];
  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: explanationPl,
    explanationPl,
    correction: exercise.expectedAnswer,
    errorTags,
    errorTag: primaryError,
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: primaryError,
      targetGrammar: "definite-articles",
      wrongFragment,
      correctFragment: noun.article,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "definite-article",
      matchedError: primaryError
    }
  });
}

function diagnoseDefiniteArticles(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("definite-articles")) return null;
  const noun = definiteArticleNounDetails(exercise, normalizedAnswer);
  if (!noun) return null;

  const standaloneArticle = /^(le|la|les|l')$/u.test(normalizedAnswer) ? normalizedAnswer : null;
  const nounPattern = noun.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const precedingArticle = normalizedAnswer.match(new RegExp(`(?:^|\\s)(le|la|les|l')\\s*${nounPattern}(?=\\s|$)`, "u"))?.[1] || standaloneArticle;

  if (!precedingArticle && new RegExp(`(?:^|\\s)${nounPattern}(?=\\s|$)`, "u").test(normalizedAnswer)) {
    return definiteArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["definite_article_missing"],
      `Przed rzeczownikiem „${noun.label}” potrzebny jest rodzajnik określony. Poprawnie: ${exercise.expectedAnswer}`,
      ""
    );
  }
  if (!precedingArticle || precedingArticle === noun.article) return null;

  if (noun.number === "plural") {
    return definiteArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["definite_article_wrong_number", "definite_article_singular_for_plural"],
      `„${noun.label}” jest w liczbie mnogiej, dlatego użyj „les”, nie „${precedingArticle}”. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  if (noun.vowelStart) {
    return definiteArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["definite_article_elision_missing"],
      `„${noun.label}” zaczyna się od samogłoski, dlatego użyj „l’”, nie „${precedingArticle}”. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  if (precedingArticle === "les") {
    return definiteArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["definite_article_wrong_number"],
      `„${noun.label}” jest w liczbie pojedynczej, dlatego nie używamy tu „les”. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  const specificTag = noun.gender === "f" ? "definite_article_le_for_feminine" : "definite_article_la_for_masculine";
  const genderLabel = noun.gender === "f" ? "żeńskiego" : "męskiego";
  return definiteArticleErrorResult(
    exercise,
    userAnswer,
    normalizedAnswer,
    noun,
    ["definite_article_wrong_gender", specificTag],
    `„${noun.label}” jest rodzaju ${genderLabel}, dlatego użyj „${noun.article}”, nie „${precedingArticle}”. Poprawnie: ${exercise.expectedAnswer}`,
    precedingArticle
  );
}

const PARTITIVE_ARTICLE_NOUNS = {
  "café": { gender: "m", number: "singular", article: "du", label: "café", vowelStart: false },
  "pain": { gender: "m", number: "singular", article: "du", label: "pain", vowelStart: false },
  "fromage": { gender: "m", number: "singular", article: "du", label: "fromage", vowelStart: false },
  "soupe": { gender: "f", number: "singular", article: "de la", label: "soupe", vowelStart: false },
  "musique": { gender: "f", number: "singular", article: "de la", label: "musique", vowelStart: false },
  "eau": { gender: "f", number: "singular", article: "de l'", label: "eau", vowelStart: true },
  "argent": { gender: "m", number: "singular", article: "de l'", label: "argent", vowelStart: true },
  "fruits": { gender: "m", number: "plural", article: "des", label: "fruits", vowelStart: false },
  "légumes": { gender: "m", number: "plural", article: "des", label: "légumes", vowelStart: false }
};

function partitiveArticleNounDetails(exercise, normalizedAnswer) {
  const explicitNoun = normalizeAnswer(exercise.articleNoun || "");
  if (explicitNoun && PARTITIVE_ARTICLE_NOUNS[explicitNoun]) return PARTITIVE_ARTICLE_NOUNS[explicitNoun];
  return Object.entries(PARTITIVE_ARTICLE_NOUNS)
    .sort(([left], [right]) => right.length - left.length)
    .find(([noun]) => new RegExp(`(?:^|\\s)${noun}(?=\\s|$)`, "u").test(normalizedAnswer))?.[1] || null;
}

function partitiveArticleErrorResult(exercise, userAnswer, normalizedAnswer, noun, errorTags, explanationPl, wrongFragment) {
  const primaryError = errorTags[0];
  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: explanationPl,
    explanationPl,
    correction: exercise.expectedAnswer,
    errorTags,
    errorTag: primaryError,
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: primaryError,
      targetGrammar: "partitive-articles",
      wrongFragment,
      correctFragment: noun.article,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "partitive-article",
      matchedError: primaryError
    }
  });
}

function diagnosePartitiveArticles(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("partitive-articles")) return null;
  const noun = partitiveArticleNounDetails(exercise, normalizedAnswer);
  if (!noun) return null;

  const normalizedExpectedArticle = normalizeAnswer(noun.article);
  const standaloneArticle = /^(du|de la|de l'|des|le|la|l'|les)$/u.test(normalizedAnswer) ? normalizedAnswer : null;
  const nounPattern = noun.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const precedingArticle = normalizedAnswer.match(
    new RegExp(`(?:^|\\s)(du|de la|de l'|des|le|la|l'|les)\\s*${nounPattern}(?=\\s|$)`, "u")
  )?.[1] || standaloneArticle;

  if (!precedingArticle && new RegExp(`(?:^|\\s)${nounPattern}(?=\\s|$)`, "u").test(normalizedAnswer)) {
    return partitiveArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["partitive_article_missing"],
      `Przed rzeczownikiem „${noun.label}” potrzebny jest rodzajnik cząstkowy. Poprawnie: ${exercise.expectedAnswer}`,
      ""
    );
  }
  if (!precedingArticle || precedingArticle === normalizedExpectedArticle) return null;

  if (noun.number === "plural") {
    if (precedingArticle === "les") {
      return partitiveArticleErrorResult(
        exercise,
        userAnswer,
        normalizedAnswer,
        noun,
        ["partitive_definite_instead_of_partitive", "partitive_les_instead_of_des"],
        `W tym zdaniu chodzi o nieokreśloną ilość „${noun.label}”, dlatego użyj „des”, nie „les”. Poprawnie: ${exercise.expectedAnswer}`,
        precedingArticle
      );
    }
    return partitiveArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["partitive_wrong_number"],
      `„${noun.label}” jest w liczbie mnogiej, dlatego użyj „des”. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  if (noun.vowelStart) {
    return partitiveArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["partitive_elision_missing"],
      `„${noun.label}” zaczyna się od samogłoski, dlatego użyj „de l’”. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  if (["le", "la", "l'", "les"].includes(precedingArticle)) {
    return partitiveArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["partitive_definite_instead_of_partitive"],
      `W tym zdaniu chodzi o nieokreśloną ilość „${noun.label}”, dlatego użyj rodzajnika cząstkowego. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  if (precedingArticle === "des") {
    return partitiveArticleErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["partitive_wrong_number"],
      `„${noun.label}” jest w liczbie pojedynczej, dlatego nie używamy tu „des”. Poprawnie: ${exercise.expectedAnswer}`,
      precedingArticle
    );
  }
  const specificTag = noun.gender === "f" ? "partitive_du_for_feminine" : "partitive_de_la_for_masculine";
  const genderLabel = noun.gender === "f" ? "żeńskiego" : "męskiego";
  return partitiveArticleErrorResult(
    exercise,
    userAnswer,
    normalizedAnswer,
    noun,
    ["partitive_wrong_gender", specificTag],
    `„${noun.label}” jest rodzaju ${genderLabel}, dlatego użyj „${noun.article}”, nie „${precedingArticle}”. Poprawnie: ${exercise.expectedAnswer}`,
    precedingArticle
  );
}

const CONTRACTED_LOCATION_NOUNS = {
  "cinéma": { label: "cinéma", gender: "m", number: "singular", a: "au", de: "du" },
  "maison": { label: "maison", gender: "f", number: "singular", a: "à la", de: "de la" },
  "école": { label: "école", gender: "f", number: "singular", vowelStart: true, a: "à l'", de: "de l'" },
  "toilettes": { label: "toilettes", gender: "f", number: "plural", a: "aux", de: "des" }
};

function contractedLocationDetails(exercise, normalizedAnswer) {
  const explicitNoun = normalizeAnswer(exercise.contractedNoun || "");
  if (explicitNoun && CONTRACTED_LOCATION_NOUNS[explicitNoun]) return CONTRACTED_LOCATION_NOUNS[explicitNoun];
  return Object.entries(CONTRACTED_LOCATION_NOUNS)
    .sort(([left], [right]) => right.length - left.length)
    .find(([noun]) => new RegExp(`(?:^|\\s)${noun}(?=\\s|$)`, "u").test(normalizedAnswer))?.[1] || null;
}

function contractedErrorResult(exercise, userAnswer, normalizedAnswer, noun, errorTags, explanationPl, wrongFragment, expectedForm) {
  const primaryError = errorTags[0];
  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: explanationPl,
    explanationPl,
    correction: exercise.expectedAnswer,
    errorTags,
    errorTag: primaryError,
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: primaryError,
      targetGrammar: "contracted-forms",
      wrongFragment,
      correctFragment: expectedForm,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "contracted-form",
      matchedError: primaryError
    }
  });
}

function diagnoseContractedForms(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("contracted-forms")) return null;
  const noun = contractedLocationDetails(exercise, normalizedAnswer);
  if (!noun) return null;
  const direction = exercise.contractedDirection === "de" ? "de" : "a";
  const expectedForm = noun[direction];
  const nounPattern = noun.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const formPattern = "(?:à le|à les|à la|à l'|au|aux|de le|de les|de la|de l'|du|des)";
  const standaloneForm = new RegExp(`^${formPattern}$`, "u").test(normalizedAnswer) ? normalizedAnswer : null;
  const usedForm = normalizedAnswer.match(new RegExp(`(?:^|\\s)(${formPattern})\\s*${nounPattern}(?=\\s|$)`, "u"))?.[1] || standaloneForm;
  const hasNoun = new RegExp(`(?:^|\\s)${nounPattern}(?=\\s|$)`, "u").test(normalizedAnswer);

  if (!usedForm && hasNoun) {
    return contractedErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["contracted_missing"],
      `Przed „${noun.label}” potrzebna jest poprawna forma z ${direction === "a" ? "à" : "de"}. Poprawnie: ${exercise.expectedAnswer}`,
      "",
      expectedForm
    );
  }
  if (!usedForm || usedForm === expectedForm) return null;

  if (direction === "a" && expectedForm === "au" && usedForm === "à le") {
    return contractedErrorResult(exercise, userAnswer, normalizedAnswer, noun, ["contracted_a_le_required"], `À + le ściąga się do au. Poprawnie: ${exercise.expectedAnswer}`, usedForm, expectedForm);
  }
  if (direction === "a" && expectedForm === "aux" && usedForm === "à les") {
    return contractedErrorResult(exercise, userAnswer, normalizedAnswer, noun, ["contracted_a_les_required"], `À + les ściąga się do aux. Poprawnie: ${exercise.expectedAnswer}`, usedForm, expectedForm);
  }
  if (direction === "de" && expectedForm === "du" && usedForm === "de le") {
    return contractedErrorResult(exercise, userAnswer, normalizedAnswer, noun, ["contracted_de_le_required"], `De + le ściąga się do du. Poprawnie: ${exercise.expectedAnswer}`, usedForm, expectedForm);
  }
  if (direction === "de" && expectedForm === "des" && usedForm === "de les") {
    return contractedErrorResult(exercise, userAnswer, normalizedAnswer, noun, ["contracted_de_les_required"], `De + les ściąga się do des. Poprawnie: ${exercise.expectedAnswer}`, usedForm, expectedForm);
  }
  if (noun.vowelStart) {
    return contractedErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["contracted_no_contraction_with_l", "contracted_elision_expected"],
      `Przed „${noun.label}” zachowujemy formę z l’. Poprawnie: ${exercise.expectedAnswer}`,
      usedForm,
      expectedForm
    );
  }
  if (noun.number === "plural") {
    return contractedErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["contracted_wrong_number"],
      `„${noun.label}” jest w liczbie mnogiej. Poprawnie: ${exercise.expectedAnswer}`,
      usedForm,
      expectedForm
    );
  }
  if (["aux", "des"].includes(usedForm)) {
    return contractedErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["contracted_wrong_number"],
      `„${noun.label}” jest w liczbie pojedynczej. Poprawnie: ${exercise.expectedAnswer}`,
      usedForm,
      expectedForm
    );
  }
  if (noun.gender === "f") {
    return contractedErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      noun,
      ["contracted_no_contraction_with_la", "contracted_wrong_gender"],
      `„${noun.label}” łączy się z la, a tej formy nie ściągamy. Poprawnie: ${exercise.expectedAnswer}`,
      usedForm,
      expectedForm
    );
  }
  return contractedErrorResult(
    exercise,
    userAnswer,
    normalizedAnswer,
    noun,
    ["contracted_wrong_gender"],
    `„${noun.label}” łączy się z le. Poprawnie: ${exercise.expectedAnswer}`,
    usedForm,
    expectedForm
  );
}

function diagnoseSimpleSentenceOrder(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("simple-sentence")) return null;
  if (!["production", "checkpoint"].includes(exercise.phase) || !normalizedAnswer.includes(" ")) return null;

  const expected = normalizeAnswer(exercise.expectedAnswer);
  const sentenceTargets = (exercise.grammarTargets || [])
    .map((target) => normalizeAnswer(target))
    .filter((target) => target.includes(" ") || target.includes("'"));
  const knownVerbFirst = /^(suis|es|est|sommes|êtes|sont|ai|as|a|avons|avez|ont)\s+(je|tu|il|elle|on|nous|vous|ils|elles)\b/u.test(normalizedAnswer);
  const targetMovedAfterComplement = sentenceTargets.some((target) =>
    normalizedAnswer.includes(target) && !normalizedAnswer.startsWith(target)
  );

  if (!knownVerbFirst && !targetMovedAfterComplement) return null;

  const explanation = `W prostym zdaniu twierdzącym użyj szyku: osoba + czasownik + reszta. Poprawnie: ${exercise.expectedAnswer}`;
  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: explanation,
    explanationPl: explanation,
    correction: exercise.expectedAnswer,
    errorTags: ["sentence_order"],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: "sentence_order",
      targetGrammar: "simple-sentence",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: "W prostym zdaniu twierdzącym najpierw stoi osoba, potem czasownik.",
      allowedExplanationPl: explanation,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: expected,
      matchedRule: "simple-sentence-order",
      matchedError: "sentence_order"
    }
  });
}

function diagnoseProduction(exercise, userAnswer, normalizedAnswer) {
  const prompt = String(exercise.promptPl || "");
  const expected = normalizeAnswer(exercise.expectedAnswer);

  if (prompt.includes("Ty mówisz") && normalizedAnswer.includes("tu parle")) {
    return result({
      status: "wrong",
      score: 0,
      messagePl: "Nie. Poprawnie: Tu parles français.",
      correction: exercise.expectedAnswer,
      errorTags: ["wrong_conjugation"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "wrong_conjugation",
        wrongFragment: "parle",
        correctFragment: "parles",
        shortRulePl: "Dla tu w czasowniku parler zapisujemy formę parles.",
        allowedExplanationPl: "Tu oznacza ty. Przy czasowniku parler poprawna forma to tu parles. Końcówka -s jest niema, ale trzeba ją zapisać.",
        examples: ["Tu parles français."]
      }),
      debug: {
        normalizedAnswer,
        expectedNormalized: expected,
        matchedRule: "tu-parles",
        matchedError: "wrong_conjugation"
      }
    });
  }

  if (prompt.includes("Lubię Francję") && normalizedAnswer.includes("j'aime france")) {
    return result({
      status: "almost",
      score: 0.5,
      messagePl: "Prawie dobrze. Brakuje rodzajnika la: J'aime la France.",
      correction: exercise.expectedAnswer,
      errorTags: ["missing_article"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "missing_article",
        wrongFragment: userAnswer,
        correctFragment: exercise.expectedAnswer,
        shortRulePl: "Przed nazwą France w tym zdaniu używamy la.",
        allowedExplanationPl: "Masz dobrą elizję J'aime, ale brakuje rodzajnika la przed France. Poprawne zdanie to J'aime la France.",
        examples: [exercise.expectedAnswer]
      }),
      debug: {
        normalizedAnswer,
        expectedNormalized: expected,
        matchedRule: "france-article",
        matchedError: "missing_article"
      }
    });
  }

  if (prompt.includes("Ona mówi") && normalizedAnswer.includes("elle parles")) {
    return result({
      status: "wrong",
      score: 0,
      messagePl: "Nie. Poprawnie: Elle parle français.",
      correction: exercise.expectedAnswer,
      errorTags: ["wrong_conjugation"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "wrong_conjugation",
        wrongFragment: "parles",
        correctFragment: "parle",
        shortRulePl: "Dla elle w tym zdaniu używamy formy parle, bez -s.",
        allowedExplanationPl: "Elle oznacza ona. Przy elle poprawna forma to parle, bez końcowego -s. Poprawne zdanie to Elle parle français.",
        examples: [exercise.expectedAnswer]
      }),
      debug: {
        normalizedAnswer,
        expectedNormalized: expected,
        matchedRule: "elle-parle",
        matchedError: "wrong_conjugation"
      }
    });
  }

  return null;
}

function validateSubjectPronouns(exercise, normalizedAnswer) {
  const pronounMap = {
    ja: "je",
    ty: "tu",
    on: "il",
    ona: "elle",
    my: "nous",
    wy: "vous",
    oni: "ils",
    one: "elles"
  };

  if (exercise.moduleId !== "subject-pronouns") return null;

  if ((exercise.targetGrammar || []).includes("je-elision") && normalizedAnswer === "je") {
    return result({
      status: "almost",
      score: 0.5,
      messagePl: "Blisko, ale przed samogłoską je skraca się do j'.",
      correction: "j'",
      errorTags: ["je-elision"],
      structuredDiagnosis: buildDiagnosis(exercise, "je", {
        errorType: "missing_elision",
        wrongFragment: "je",
        correctFragment: "j'",
        shortRulePl: "Je skraca się do j' przed samogłoską.",
        allowedExplanationPl: "Przed aime nie piszemy pełnego je. Poprawna skrócona forma to j'.",
        examples: ["J'aime la France."]
      }),
      shouldCountForMastery: false,
      debug: {
        normalizedAnswer,
        expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
        matchedRule: "je-elision",
        matchedError: "missing-elision"
      }
    });
  }

  const prompt = String(exercise.promptPl || "");
  const expectedPronoun = pronounMap[normalizeAnswer(prompt.replace("Przetłumacz zaimek: ", ""))];
  if (expectedPronoun && normalizedAnswer === expectedPronoun) {
    return result({
      status: "correct",
      score: 1,
      messagePl: exercise.feedbackCorrectPl,
      structuredDiagnosis: buildDiagnosis(exercise, normalizedAnswer, {
        errorType: "none",
        wrongFragment: null,
        correctFragment: exercise.expectedAnswer,
        shortRulePl: exercise.miniRulePl || "Odpowiedź jest zgodna z lekcją.",
        allowedExplanationPl: exercise.feedbackCorrectPl || "Dobrze.",
        examples: [exercise.expectedAnswer].filter(Boolean)
      }),
      shouldCountForMastery: true,
      debug: {
        normalizedAnswer,
        expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
        matchedRule: "subject-pronouns",
        matchedError: null
      }
    });
  }

  return null;
}

function diagnoseSimpleQuestions(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("simple-questions")) return null;

  const expectedEndsWithQuestionMark = exercise.expectedAnswer.trim().endsWith("?");
  const userEndsWithQuestionMark = userAnswer.trim().endsWith("?");
  if (expectedEndsWithQuestionMark && !userEndsWithQuestionMark) {
    return result({
      status: "wrong",
      finalStatus: "wrong",
      grammarStatus: "wrong",
      ...lexicalDecorations(exercise, userAnswer),
      score: 0,
      messagePl: "Niepoprawna odpowiedź. Pytanie musi kończyć się znakiem zapytania (?).",
      explanationPl: "Upewnij się, że na końcu pytania stawiasz znak zapytania (?).",
      correction: exercise.expectedAnswer,
      errorTags: ["question_missing_question_mark"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "question_missing_question_mark",
        targetGrammar: "simple-questions",
        wrongFragment: userAnswer,
        correctFragment: exercise.expectedAnswer,
        shortRulePl: "Pytanie w piśmie musi kończyć się znakiem zapytania (?).",
        allowedExplanationPl: "Zapomniałeś o znaku zapytania na końcu zdania.",
        examples: [exercise.expectedAnswer]
      })
    });
  }

  const wrongElisionRegex = /\best-ce\s+que\s+([aeiouyœh]\S*)/iu;
  const matchElision = normalizedAnswer.match(wrongElisionRegex);
  if (matchElision) {
    const wrongFragment = matchElision[0];
    const pronounOrWord = matchElision[1];
    const correctFragment = `est-ce qu'${pronounOrWord}`;
    return result({
      status: "wrong",
      finalStatus: "wrong",
      grammarStatus: "wrong",
      ...lexicalDecorations(exercise, userAnswer),
      score: 0,
      messagePl: `Błąd elizji. Przed samogłoską używaj „est-ce qu’”, a nie „est-ce que”.`,
      explanationPl: `Przed słowami zaczynającymi się od samogłoski (jak „${pronounOrWord}”) skracamy „est-ce que” do „est-ce qu’”.`,
      correction: exercise.expectedAnswer,
      errorTags: ["question_wrong_elision"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "question_wrong_elision",
        targetGrammar: "simple-questions",
        wrongFragment,
        correctFragment,
        shortRulePl: "Przed samogłoską est-ce que skraca się do est-ce qu’.",
        allowedExplanationPl: `Zapisz „est-ce qu’${pronounOrWord}” zamiast „est-ce que ${pronounOrWord}”.`,
        examples: [exercise.expectedAnswer]
      })
    });
  }

  const missingEstCeQuePatterns = [
    /\b(?:est|es)\s+(?:je|tu|il|elle|on|nous|vous|ils|elles)\s+(?:parle|parles|parlons|parlez|parlent|suis|es|est|sommes|êtes|sont|ai|as|a|avons|avez|ont|aime|aimes|aimons|aimez|aiment|habite|habites|habitons|habitez|habitent|regarde|regardes|regardons|regardez|regardent|travaille|travailles|travaillons|travaillez|travaillent|étudie|étudies|étudions|étudiez|étudient)\b/iu,
    /\best-ce\s+(?:je|tu|il|elle|on|nous|vous|ils|elles)\b/iu,
    /\best\s+que\s+(?:je|tu|il|elle|on|nous|vous|ils|elles)\b/iu,
    /\best\s+ce\s+que\b/iu,
    /\best-ce-que\b/iu
  ];

  let matchesMissingEstCeQue = false;
  let missingEstCeQueMatchedText = "";
  for (const pattern of missingEstCeQuePatterns) {
    const match = normalizedAnswer.match(pattern);
    if (match) {
      matchesMissingEstCeQue = true;
      missingEstCeQueMatchedText = match[0];
      break;
    }
  }

  if (matchesMissingEstCeQue) {
    return result({
      status: "wrong",
      finalStatus: "wrong",
      grammarStatus: "wrong",
      ...lexicalDecorations(exercise, userAnswer),
      score: 0,
      messagePl: `Błąd w konstrukcji pytania. Użyj pełnego zwrotu „est-ce que”.`,
      explanationPl: `Aby zadać pytanie oznaczające „czy”, używamy zwrotu „est-ce que” przed twierdzeniem.`,
      correction: exercise.expectedAnswer,
      errorTags: ["question_missing_est_ce_que"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "question_missing_est_ce_que",
        targetGrammar: "simple-questions",
        wrongFragment: missingEstCeQueMatchedText,
        correctFragment: "est-ce que",
        shortRulePl: "Pytanie zaczynamy od „est-ce que” (lub „est-ce qu’”).",
        allowedExplanationPl: `Prawidłowy zwrot pytający to „est-ce que”. Zapisałeś „${missingEstCeQueMatchedText}”.`,
        examples: [exercise.expectedAnswer]
      })
    });
  }

  const wrongOrderEstCeQue = /^(?!\s*(?:où|quand|comment|pourquoi|est-ce)\b)\S+.*\best-ce\s+qu/iu;
  if (wrongOrderEstCeQue.test(normalizedAnswer)) {
    return result({
      status: "wrong",
      finalStatus: "wrong",
      grammarStatus: "wrong",
      ...lexicalDecorations(exercise, userAnswer),
      score: 0,
      messagePl: `Błędny szyk zdania. Zwrot „est-ce que” powinien być na początku pytania.`,
      explanationPl: `W pytaniach z „est-ce que” szyk zdania jest następujący: (słówko pytające) + est-ce que + podmiot + czasownik.`,
      correction: exercise.expectedAnswer,
      errorTags: ["question_wrong_order"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "question_wrong_order",
        targetGrammar: "simple-questions",
        wrongFragment: userAnswer,
        correctFragment: exercise.expectedAnswer,
        shortRulePl: "Zwrot „est-ce que” stawia się na początku zdania (lub po słówku pytającym).",
        allowedExplanationPl: `Zły szyk zdania. Poprawnie: ${exercise.expectedAnswer}`,
        examples: [exercise.expectedAnswer]
      })
    });
  }

  const inversionPronounRegex = /\b(parles|êtes|sommes|avez|as|aime|habite|regardez|travaillez|étudiez|parlez)\s+(tu|vous|nous|il|elle|on|ils|elles)\b/iu;
  const matchHyphen = normalizedAnswer.match(inversionPronounRegex);
  if (matchHyphen) {
    const verb = matchHyphen[1];
    const pronoun = matchHyphen[2];
    const correctFragment = `${verb}-${pronoun}`;
    return result({
      status: "wrong",
      finalStatus: "wrong",
      grammarStatus: "wrong",
      ...lexicalDecorations(exercise, userAnswer),
      score: 0,
      messagePl: `Brak łącznika. W pytaniu przez inwersję połącz czasownik z zaimkiem myślnikiem: ${correctFragment}.`,
      explanationPl: `Czasownik i zaimek podmiotowy w inwersji muszą być połączone myślnikiem, np. „${verb}-${pronoun}”.`,
      correction: exercise.expectedAnswer,
      errorTags: ["question_missing_hyphen"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "question_missing_hyphen",
        targetGrammar: "simple-questions",
        wrongFragment: `${verb} ${pronoun}`,
        correctFragment,
        shortRulePl: "W inwersji czasownik i zaimek podmiotowy łączymy myślnikiem.",
        allowedExplanationPl: `Użyj myślnika w „${verb}-${pronoun}” zamiast spacji.`,
        examples: [exercise.expectedAnswer]
      })
    });
  }

  const tInversionMatch = normalizedAnswer.match(/\b(aime|habite|regarde|travaille|étudie|a)(?:\s+t\s+|-t\s+|\s+t-|-|(?:\s+))?(il|elle|on)\b/iu);
  if (tInversionMatch) {
    const verb = tInversionMatch[1];
    const pronoun = tInversionMatch[2];
    const correctFullForm = `${verb}-t-${pronoun}`;
    const expectedNorm = normalizeAnswer(exercise.expectedAnswer);
    if (expectedNorm.includes(correctFullForm) && !normalizedAnswer.includes(correctFullForm)) {
      return result({
        status: "wrong",
        finalStatus: "wrong",
        grammarStatus: "wrong",
        ...lexicalDecorations(exercise, userAnswer),
        score: 0,
        messagePl: `Brakująca litera -t-. Użyj formy: ${correctFullForm}.`,
        explanationPl: `Jeśli czasownik kończy się samogłoską, a zaimek podmiotowy zaczyna się samogłoską, łączymy je za pomocą „-t-”.`,
        correction: exercise.expectedAnswer,
        errorTags: ["question_missing_hyphen"],
        structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
          errorType: "question_missing_hyphen",
          targetGrammar: "simple-questions",
          wrongFragment: tInversionMatch[0],
          correctFragment: correctFullForm,
          shortRulePl: "W inwersji przed zaimkami il/elle/on dodajemy -t- jeśli czasownik kończy się na samogłoskę.",
          allowedExplanationPl: `Poprawna inwersja to „${correctFullForm}”.`,
          examples: [exercise.expectedAnswer]
        })
      });
    }
  }

  const ALL_VERB_FORMS = {
    etre: {
      je: "suis", tu: "es", il: "est", elle: "est", on: "est",
      nous: "sommes", vous: "êtes", ils: "sont", elles: "sont"
    },
    avoir: {
      je: "ai", "j'": "ai", tu: "as", il: "a", elle: "a", on: "a",
      nous: "avons", vous: "avez", ils: "ont", elles: "ont"
    },
    parler: {
      je: "parle", tu: "parles", il: "parle", elle: "parle", on: "parle",
      nous: "parlons", vous: "parlez", ils: "parlent", elles: "parlent"
    },
    aimer: {
      je: "aime", "j'": "aime", tu: "aimes", il: "aime", elle: "aime", on: "aime",
      nous: "aimons", vous: "aimez", ils: "aiment", elles: "aiment"
    },
    habiter: {
      je: "habite", "j'": "habite", tu: "habites", il: "habite", elle: "habite", on: "habite",
      nous: "habitons", vous: "habitez", ils: "habitent", elles: "habitent"
    },
    regarder: {
      je: "regarde", tu: "regardes", il: "regarde", elle: "regarde", on: "regarde",
      nous: "regardons", vous: "regardez", ils: "regardent", elles: "regardent"
    },
    travailler: {
      je: "travaille", tu: "travailles", il: "travaille", elle: "travaille", on: "travaille",
      nous: "travaillons", vous: "travaillez", ils: "travaillent", elles: "travaillent"
    },
    etudier: {
      je: "étudie", tu: "étudies", il: "étudie", elle: "étudie", on: "étudie",
      nous: "étudions", vous: "étudiez", ils: "étudient", elles: "étudient"
    }
  };

  const FORM_TO_VERB_INFO = {};
  for (const [infinitive, forms] of Object.entries(ALL_VERB_FORMS)) {
    for (const [p, f] of Object.entries(forms)) {
      const normForm = stripAccents(normalizeAnswer(f));
      if (!FORM_TO_VERB_INFO[normForm]) {
        FORM_TO_VERB_INFO[normForm] = [];
      }
      FORM_TO_VERB_INFO[normForm].push({ infinitive, pronoun: p, form: f });
    }
  }

  let expectedInfinitive = null;
  let expectedPronoun = null;
  const expectedNorm = normalizeAnswer(exercise.expectedAnswer);
  const expectedTokens = expectedNorm.replace(/[?.,!]/g, "").replace(/-/g, " ").split(/\s+/);
  const pronouns = ['je', 'tu', 'il', 'elle', 'on', 'nous', 'vous', 'ils', 'elles', "j'"];
  for (const token of expectedTokens) {
    if (pronouns.includes(token)) {
      expectedPronoun = token;
      break;
    }
  }
  for (const token of expectedTokens) {
    if (token === "est" && expectedNorm.includes("est-ce")) {
      continue;
    }
    const normToken = stripAccents(token);
    if (FORM_TO_VERB_INFO[normToken]) {
      expectedInfinitive = FORM_TO_VERB_INFO[normToken][0].infinitive;
      break;
    }
  }

  const userTokens = normalizedAnswer.replace(/[?.,!]/g, "").replace(/-/g, " ").split(/\s+/);
  let userPronoun = null;
  for (const token of userTokens) {
    if (pronouns.includes(token)) {
      userPronoun = token;
      break;
    }
  }

  if (expectedInfinitive && (userPronoun || expectedPronoun)) {
    const activePronoun = userPronoun || expectedPronoun;
    const correctForm = ALL_VERB_FORMS[expectedInfinitive][activePronoun];
    if (correctForm) {
      const correctFormNorm = stripAccents(normalizeAnswer(correctForm));
      const allFormsOfThisVerb = Object.values(ALL_VERB_FORMS[expectedInfinitive]).map(f => stripAccents(normalizeAnswer(f)));
      let userWrongForm = null;
      for (const token of userTokens) {
        const normToken = stripAccents(token);
        if (allFormsOfThisVerb.includes(normToken) && normToken !== correctFormNorm) {
          userWrongForm = token;
          break;
        }
      }
      if (userWrongForm) {
        return result({
          status: "wrong",
          finalStatus: "wrong",
          grammarStatus: "wrong",
          ...lexicalDecorations(exercise, userAnswer),
          score: 0,
          messagePl: `Błąd odmiany czasownika. Dla osoby „${activePronoun}” poprawna forma to „${correctForm}”.`,
          explanationPl: `Czasownik „${expectedInfinitive}” odmienia się dla „${activePronoun}” jako „${correctForm}”, a nie „${userWrongForm}”.`,
          correction: exercise.expectedAnswer,
          errorTags: ["question_wrong_verb_form"],
          structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
            errorType: "question_wrong_verb_form",
            targetGrammar: "simple-questions",
            wrongFragment: userWrongForm,
            correctFragment: correctForm,
            shortRulePl: `Dla ${activePronoun} używamy formy ${correctForm}.`,
            allowedExplanationPl: `Forma czasownika „${userWrongForm}” jest niepoprawna. Powinno być „${correctForm}”.`,
            examples: [exercise.expectedAnswer]
          })
        });
      }
    }
  }

  return null;
}

export function validateFrenchResponse(exercise, userAnswer, grammarDatabase, progressStore) {
  const normalizedAnswer = normalizeAnswer(userAnswer);
  const expectedNormalized = normalizeAnswer(exercise.expectedAnswer);
  const debugBase = {
    normalizedAnswer,
    expectedNormalized,
    matchedRule: null,
    matchedError: null
  };

  if (!normalizedAnswer) {
    return result({
      messagePl: "Wpisz odpowiedź przed sprawdzeniem.",
      correction: null,
      errorTags: ["empty-answer"],
      shouldCountForMastery: false,
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "empty_answer",
        targetGrammar: "",
        wrongFragment: "",
        correctFragment: "",
        shortRulePl: "Najpierw wpisz odpowiedź.",
        allowedExplanationPl: "Wpisz odpowiedź przed sprawdzeniem.",
        examples: []
      }),
      debug: { ...debugBase, matchedError: "empty-answer" }
    });
  }

  if (["multiple_choice", "short_answer", "cloze"].includes(exercise.type) && exactMatch(exercise, normalizedAnswer)) {
    return result({
      status: "correct",
      finalStatus: "correct",
      grammarStatus: "correct",
      ...lexicalDecorations(exercise, userAnswer),
      score: 1,
      messagePl: exercise.feedbackCorrectPl || "Dobrze.",
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "none",
        wrongFragment: null,
        correctFragment: exercise.expectedAnswer,
        shortRulePl: exercise.miniRulePl || "Odpowiedź jest zgodna z lekcją.",
        allowedExplanationPl: exercise.feedbackCorrectPl || "Dobrze.",
        examples: [exercise.expectedAnswer].filter(Boolean)
      }),
      shouldCountForMastery: true,
      debug: { ...debugBase, matchedRule: "exact-match" }
    });
  }

  const fillBlankScopeResult = validateFillBlankScope(exercise, userAnswer, normalizedAnswer);
  if (fillBlankScopeResult) return fillBlankScopeResult;

  if (accentOnlyMatch(exercise, normalizedAnswer)) {
    return result({
      status: "almost",
      score: 0.5,
      messagePl: "Prawie dobrze. Brakuje francuskich znaków.",
      correction: exercise.expectedAnswer,
      warningTags: ["missing-accents"],
      structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
        errorType: "missing_accents",
        wrongFragment: userAnswer,
        correctFragment: exercise.expectedAnswer,
        shortRulePl: "Francuskie znaki są częścią poprawnej pisowni.",
        allowedExplanationPl: `Forma jest blisko, ale zapisz francuskie znaki: ${exercise.expectedAnswer}.`,
        examples: [exercise.expectedAnswer]
      }),
      shouldCountForMastery: false,
      debug: { ...debugBase, matchedRule: "accent-warning" }
    });
  }

  const simpleQuestionsResult = diagnoseSimpleQuestions(exercise, userAnswer, normalizedAnswer);
  if (simpleQuestionsResult) return simpleQuestionsResult;

  const indefiniteArticleResult = diagnoseIndefiniteArticles(exercise, userAnswer, normalizedAnswer);
  if (indefiniteArticleResult) return indefiniteArticleResult;

  const definiteArticleResult = diagnoseDefiniteArticles(exercise, userAnswer, normalizedAnswer);
  if (definiteArticleResult) return definiteArticleResult;

  const partitiveArticleResult = diagnosePartitiveArticles(exercise, userAnswer, normalizedAnswer);
  if (partitiveArticleResult) return partitiveArticleResult;

  const contractedFormResult = diagnoseContractedForms(exercise, userAnswer, normalizedAnswer);
  if (contractedFormResult) return contractedFormResult;

  const negationResult = diagnoseNegation(exercise, userAnswer, normalizedAnswer);
  if (negationResult) return negationResult;

  const productionResult = diagnoseProduction(exercise, userAnswer, normalizedAnswer);
  if (productionResult) return productionResult;

  const simpleSentenceOrderResult = diagnoseSimpleSentenceOrder(exercise, userAnswer, normalizedAnswer);
  if (simpleSentenceOrderResult) return simpleSentenceOrderResult;

  const etreResult = diagnoseEtre(exercise, userAnswer, normalizedAnswer);
  if (etreResult) return etreResult;

  const avoirResult = diagnoseAvoir(exercise, userAnswer, normalizedAnswer);
  if (avoirResult) return avoirResult;

  const erPresentResult = diagnoseErPresent(exercise, userAnswer, normalizedAnswer);
  if (erPresentResult) return erPresentResult;

  const lexicalResult = lexicalAlmostResult(exercise, userAnswer, normalizedAnswer, grammarDatabase);
  if (lexicalResult) return lexicalResult;

  const specificResult = validateSubjectPronouns(exercise, normalizedAnswer, grammarDatabase, progressStore);
  if (specificResult) return specificResult;

  return result({
    messagePl: exercise.feedbackWrongPl || "Niepoprawna odpowiedź.",
    correction: exercise.expectedAnswer,
    errorTags: exercise.errorTags || [],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: (exercise.errorTags || [])[0] || "wrong_answer",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      allowedExplanationPl: exercise.feedbackWrongPl || `Poprawna odpowiedź to ${exercise.expectedAnswer}.`,
      examples: [exercise.expectedAnswer].filter(Boolean)
    }),
    debug: { ...debugBase, matchedError: (exercise.errorTags || [])[0] || "wrong-answer" }
  });
}
