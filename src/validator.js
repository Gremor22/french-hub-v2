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

const REGULAR_PLURAL_NOUNS = {
  "cafés": "café",
  "livres": "livre",
  "voitures": "voiture",
  "maisons": "maison",
  "écoles": "école",
  "films": "film",
  "étudiants": "étudiant",
  "étudiantes": "étudiante"
};

function pluralErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl, wrongFragment, correctFragment) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "noun-plurals",
      wrongFragment,
      correctFragment,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "noun-plurals",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseNounPlurals(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("noun-plurals")) return null;
  const plural = normalizeAnswer(exercise.pluralNoun || "");
  const singular = REGULAR_PLURAL_NOUNS[plural];
  const expectedArticle = normalizeAnswer(exercise.pluralArticle || "");
  if (!plural || !singular) return null;

  const pluralPattern = plural.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const singularPattern = singular.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const hasPlural = new RegExp(`(?:^|\\s)${pluralPattern}(?=\\s|$)`, "u").test(normalizedAnswer) || normalizedAnswer === plural;
  const hasSingular = new RegExp(`(?:^|\\s)${singularPattern}(?=\\s|$)`, "u").test(normalizedAnswer) || normalizedAnswer === singular;
  const article = normalizedAnswer.match(new RegExp(`(?:^|\\s)(un|une|des|le|la|l'|les)\\s+${pluralPattern}(?=\\s|$)`, "u"))?.[1] || null;

  if (hasSingular && !hasPlural) {
    return pluralErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["plural_missing_s"],
      `W regularnej liczbie mnogiej dodajemy -s: ${singular} → ${plural}.`,
      singular,
      plural
    );
  }
  if (hasPlural && article && expectedArticle && article !== expectedArticle) {
    const mismatch = ["un", "une", "le", "la", "l'"].includes(article);
    return pluralErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      mismatch
        ? ["plural_article_number_mismatch", "plural_singular_article_with_plural"]
        : ["plural_wrong_article", "plural_des_vs_les_basic"],
      `Rzeczownik „${plural}” jest w liczbie mnogiej; w tym zdaniu użyj „${expectedArticle}”, nie „${article}”.`,
      article,
      expectedArticle
    );
  }
  return null;
}

const CONTROLLED_ADJECTIVE_GENDER_FORMS = {
  "content": { masculine: "content", feminine: "contente", changes: true },
  "petit": { masculine: "petit", feminine: "petite", changes: true },
  "grand": { masculine: "grand", feminine: "grande", changes: true },
  "intelligent": { masculine: "intelligent", feminine: "intelligente", changes: true },
  "amusant": { masculine: "amusant", feminine: "amusante", changes: true },
  "calme": { masculine: "calme", feminine: "calme", changes: false },
  "jeune": { masculine: "jeune", feminine: "jeune", changes: false }
};

function adjectiveGenderErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl, wrongFragment, correctFragment) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "feminine-adjectives",
      wrongFragment,
      correctFragment,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "feminine-adjectives",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseFeminineAdjectives(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("feminine-adjectives")) return null;
  const masculine = normalizeAnswer(exercise.adjectiveMasculine || "");
  const form = CONTROLLED_ADJECTIVE_GENDER_FORMS[masculine];
  if (!form || !form.changes) return null;
  const expectedForm = exercise.subjectGender === "m" ? form.masculine : form.feminine;
  const wrongForm = exercise.subjectGender === "m" ? form.feminine : form.masculine;
  const wrongPattern = wrongForm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!new RegExp(`(?:^|\\s)${wrongPattern}(?=\\s|$)`, "u").test(normalizedAnswer) && normalizedAnswer !== wrongForm) return null;

  if (exercise.subjectGender === "f") {
    return adjectiveGenderErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["adjective_feminine_missing_e", "adjective_masculine_used_for_feminine", "adjective_wrong_gender"],
      `Przy elle używamy formy żeńskiej przymiotnika: ${expectedForm}.`,
      wrongForm,
      expectedForm
    );
  }
  return adjectiveGenderErrorResult(
    exercise,
    userAnswer,
    normalizedAnswer,
    ["adjective_wrong_gender", "adjective_feminine_used_for_masculine"],
    `Przy il używamy formy męskiej przymiotnika: ${expectedForm}.`,
    wrongForm,
    expectedForm
  );
}

const CONTROLLED_ADJECTIVE_POSITION_ERRORS = {
  "une rouge voiture": {
    correct: "une voiture rouge",
    tag: "adjective_position_after_noun_expected",
    rulePl: "Kolor rouge stoi po rzeczowniku: une voiture rouge."
  },
  "un intéressant livre": {
    correct: "un livre intéressant",
    tag: "adjective_position_after_noun_expected",
    rulePl: "W tym opisie intéressant stoi po rzeczowniku: un livre intéressant."
  },
  "une calme maison": {
    correct: "une maison calme",
    tag: "adjective_position_after_noun_expected",
    rulePl: "W tym kontrolowanym wzorcu calme stoi po rzeczowniku: une maison calme."
  },
  "une voiture petite": {
    correct: "une petite voiture",
    tag: "adjective_position_before_noun_expected",
    rulePl: "Częsty krótki przymiotnik petite stoi przed rzeczownikiem: une petite voiture."
  },
  "un livre petit": {
    correct: "un petit livre",
    tag: "adjective_position_before_noun_expected",
    rulePl: "Częsty krótki przymiotnik petit stoi przed rzeczownikiem: un petit livre."
  },
  "une petit voiture": {
    correct: "une petite voiture",
    tag: "adjective_position_wrong_agreement",
    rulePl: "Przy rzeczowniku żeńskim voiture używamy petite: une petite voiture."
  },
  "un petite livre": {
    correct: "un petit livre",
    tag: "adjective_position_wrong_agreement",
    rulePl: "Przy rzeczowniku męskim livre używamy petit: un petit livre."
  },
  "j'ai une voiture petite": {
    correct: "j'ai une petite voiture",
    tag: "adjective_position_before_noun_expected",
    rulePl: "W zdaniu zachowujemy szyk: J'ai une petite voiture."
  },
  "c'est une rouge voiture": {
    correct: "c'est une voiture rouge",
    tag: "adjective_position_after_noun_expected",
    rulePl: "Kolor rouge stoi po rzeczowniku: C'est une voiture rouge."
  }
};

function diagnoseAdjectivePosition(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("adjective-position")) return null;
  const controlledError = CONTROLLED_ADJECTIVE_POSITION_ERRORS[normalizedAnswer];
  if (!controlledError || normalizeAnswer(exercise.expectedAnswer) !== controlledError.correct) return null;
  const errorTags = controlledError.tag === "adjective_position_wrong_agreement"
    ? ["adjective_position_wrong_agreement"]
    : [controlledError.tag, "adjective_position_wrong_order"];
  return result({
    status: "wrong",
    finalStatus: "wrong",
    grammarStatus: "wrong",
    ...lexicalDecorations(exercise, userAnswer),
    score: 0,
    messagePl: controlledError.rulePl,
    explanationPl: controlledError.rulePl,
    correction: exercise.expectedAnswer,
    errorTags,
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "adjective-position",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: controlledError.rulePl,
      allowedExplanationPl: controlledError.rulePl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "adjective-position",
      matchedError: errorTags[0]
    }
  });
}

const POSSESSIVE_NOUNS = {
  "livre": { gender: "m", number: "singular", vowelStart: false },
  "livres": { gender: "m", number: "plural", vowelStart: false },
  "café": { gender: "m", number: "singular", vowelStart: false },
  "cafés": { gender: "m", number: "plural", vowelStart: false },
  "film": { gender: "m", number: "singular", vowelStart: false },
  "films": { gender: "m", number: "plural", vowelStart: false },
  "voiture": { gender: "f", number: "singular", vowelStart: false },
  "voitures": { gender: "f", number: "plural", vowelStart: false },
  "maison": { gender: "f", number: "singular", vowelStart: false },
  "maisons": { gender: "f", number: "plural", vowelStart: false },
  "école": { gender: "f", number: "singular", vowelStart: true },
  "écoles": { gender: "f", number: "plural", vowelStart: false }
};

const POSSESSIVE_FORMS = {
  je: { m: "mon", f: "ma", plural: "mes", vowel: "mon" },
  tu: { m: "ton", f: "ta", plural: "tes", vowel: "ton" },
  il: { m: "son", f: "sa", plural: "ses", vowel: "son" },
  elle: { m: "son", f: "sa", plural: "ses", vowel: "son" },
  nous: { m: "notre", f: "notre", plural: "nos", vowel: "notre" },
  vous: { m: "votre", f: "votre", plural: "vos", vowel: "votre" },
  ils: { m: "leur", f: "leur", plural: "leurs", vowel: "leur" },
  elles: { m: "leur", f: "leur", plural: "leurs", vowel: "leur" }
};

function expectedPossessiveFor(owner, noun) {
  const forms = POSSESSIVE_FORMS[owner];
  if (!forms || !noun) return null;
  if (noun.number === "plural") return forms.plural;
  if (noun.vowelStart && ["je", "tu", "il", "elle"].includes(owner)) return forms.vowel;
  return forms[noun.gender];
}

function possessiveErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl, wrongForm, correctForm) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "possessives",
      wrongFragment: wrongForm,
      correctFragment: correctForm,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "possessives",
      matchedError: errorTags[0]
    }
  });
}

function diagnosePossessives(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("possessives")) return null;
  const owner = normalizeAnswer(exercise.possessiveOwner || "");
  const nounKey = normalizeAnswer(exercise.possessiveNoun || "");
  const noun = POSSESSIVE_NOUNS[nounKey];
  const correctForm = expectedPossessiveFor(owner, noun);
  if (!noun || !correctForm) return null;

  const possessiveForms = "(mon|ma|mes|ton|ta|tes|son|sa|ses|notre|nos|votre|vos|leur|leurs)";
  const nounPattern = nounKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const usedForm = /^(mon|ma|mes|ton|ta|tes|son|sa|ses|notre|nos|votre|vos|leur|leurs)$/u.test(normalizedAnswer)
    ? normalizedAnswer
    : normalizedAnswer.match(new RegExp(`(?:^|\\s)${possessiveForms}\\s+${nounPattern}(?=\\s|$)`, "u"))?.[1] || null;
  if (!usedForm && new RegExp(`(?:^|\\s)${nounPattern}(?=\\s|$)`, "u").test(normalizedAnswer)) {
    return possessiveErrorResult(
      exercise, userAnswer, normalizedAnswer, ["possessive_missing"],
      `Przed rzeczownikiem „${nounKey}” potrzebna jest forma dzierżawcza.`, "", correctForm
    );
  }
  if (!usedForm || usedForm === correctForm) return null;

  if (noun.vowelStart && ["ma", "ta", "sa"].includes(usedForm)) {
    return possessiveErrorResult(
      exercise, userAnswer, normalizedAnswer, ["possessive_vowel_exception", "possessive_form_mismatch"],
      `Przed żeńskim rzeczownikiem zaczynającym się od samogłoski użyj „${correctForm}”, nie „${usedForm}”.`,
      usedForm, correctForm
    );
  }
  const pluralForms = new Set(["mes", "tes", "ses", "nos", "vos", "leurs"]);
  if (noun.number === "plural" || pluralForms.has(usedForm)) {
    const tag = noun.number === "plural" ? "possessive_plural_required" : "possessive_singular_required";
    return possessiveErrorResult(
      exercise, userAnswer, normalizedAnswer, ["possessive_wrong_number", tag],
      `Forma dzierżawcza musi zgadzać się z liczbą rzeczownika „${nounKey}”: użyj „${correctForm}”, nie „${usedForm}”.`,
      usedForm, correctForm
    );
  }
  return possessiveErrorResult(
    exercise, userAnswer, normalizedAnswer, ["possessive_wrong_gender", "possessive_form_mismatch"],
    `Forma dzierżawcza musi zgadzać się z rzeczownikiem „${nounKey}”: użyj „${correctForm}”, nie „${usedForm}”.`,
    usedForm, correctForm
  );
}

const DEMONSTRATIVE_NOUNS = {
  "livre": { gender: "m", number: "singular", vowelStart: false },
  "livres": { gender: "m", number: "plural", vowelStart: false },
  "café": { gender: "m", number: "singular", vowelStart: false },
  "cafés": { gender: "m", number: "plural", vowelStart: false },
  "film": { gender: "m", number: "singular", vowelStart: false },
  "films": { gender: "m", number: "plural", vowelStart: false },
  "étudiant": { gender: "m", number: "singular", vowelStart: true },
  "étudiants": { gender: "m", number: "plural", vowelStart: false },
  "hôtel": { gender: "m", number: "singular", vowelStart: true },
  "voiture": { gender: "f", number: "singular", vowelStart: false },
  "voitures": { gender: "f", number: "plural", vowelStart: false },
  "maison": { gender: "f", number: "singular", vowelStart: false },
  "maisons": { gender: "f", number: "plural", vowelStart: false },
  "école": { gender: "f", number: "singular", vowelStart: true },
  "écoles": { gender: "f", number: "plural", vowelStart: false }
};

function expectedDemonstrativeFor(noun) {
  if (!noun) return null;
  if (noun.number === "plural") return "ces";
  if (noun.gender === "f") return "cette";
  return noun.vowelStart ? "cet" : "ce";
}

function demonstrativeErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl, wrongForm, correctForm) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "demonstratives",
      wrongFragment: wrongForm,
      correctFragment: correctForm,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "demonstratives",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseDemonstratives(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("demonstratives")) return null;
  const nounKey = normalizeAnswer(exercise.demonstrativeNoun || "");
  const noun = DEMONSTRATIVE_NOUNS[nounKey];
  const correctForm = expectedDemonstrativeFor(noun);
  if (!noun || !correctForm) return null;

  const forms = "(ce|cet|cette|ces)";
  const nounPattern = nounKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const usedForm = /^(ce|cet|cette|ces)$/u.test(normalizedAnswer)
    ? normalizedAnswer
    : normalizedAnswer.match(new RegExp(`(?:^|\\s)${forms}\\s+${nounPattern}(?=\\s|$)`, "u"))?.[1] || null;
  if (!usedForm && new RegExp(`(?:^|\\s)${nounPattern}(?=\\s|$)`, "u").test(normalizedAnswer)) {
    return demonstrativeErrorResult(
      exercise, userAnswer, normalizedAnswer, ["demonstrative_missing"],
      `Przed rzeczownikiem „${nounKey}” potrzebna jest forma wskazująca.`, "", correctForm
    );
  }
  if (!usedForm || usedForm === correctForm) return null;

  if (noun.number === "plural" || usedForm === "ces") {
    const tag = noun.number === "plural" ? "demonstrative_ces_required" : "demonstrative_plural_used_for_singular";
    return demonstrativeErrorResult(
      exercise, userAnswer, normalizedAnswer, ["demonstrative_wrong_number", tag],
      `Forma wskazująca musi zgadzać się z liczbą rzeczownika „${nounKey}”: użyj „${correctForm}”, nie „${usedForm}”.`,
      usedForm, correctForm
    );
  }
  if (noun.gender === "m" && noun.vowelStart) {
    return demonstrativeErrorResult(
      exercise, userAnswer, normalizedAnswer, ["demonstrative_vowel_exception", "demonstrative_cet_required"],
      `Przed męskim rzeczownikiem zaczynającym się od samogłoski lub h niemego użyj „${correctForm}”, nie „${usedForm}”.`,
      usedForm, correctForm
    );
  }
  const mismatchTag = noun.gender === "f" ? "demonstrative_ce_for_feminine" : "demonstrative_cette_for_masculine";
  return demonstrativeErrorResult(
    exercise, userAnswer, normalizedAnswer, ["demonstrative_wrong_gender", mismatchTag],
    `Forma wskazująca musi zgadzać się z rodzajem rzeczownika „${nounKey}”: użyj „${correctForm}”, nie „${usedForm}”.`,
    usedForm, correctForm
  );
}

function placeErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "place-prepositions",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "place-prepositions",
      matchedError: errorTags[0]
    }
  });
}

function diagnosePlacePrepositions(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("place-prepositions")) return null;
  const expected = normalizeAnswer(exercise.expectedAnswer);

  if (expected.includes("sur") && (normalizedAnswer === "sous" || normalizedAnswer.includes("sous la table"))) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_preposition_wrong_choice", "place_sur_sous_confusion"], "Sur oznacza położenie na powierzchni, a sous pod nią.");
  }
  if (expected.includes("sous") && (normalizedAnswer === "sur" || normalizedAnswer.includes("sur la table"))) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_preposition_wrong_choice", "place_sur_sous_confusion"], "Sous oznacza położenie pod obiektem, a sur na nim.");
  }
  if (expected.includes("devant") && (normalizedAnswer === "derrière" || normalizedAnswer.includes("derrière la maison"))) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_preposition_wrong_choice", "place_devant_derriere_confusion"], "Devant oznacza „przed”, a derrière „za”.");
  }
  if (expected.includes("derrière") && (normalizedAnswer === "devant" || normalizedAnswer.includes("devant la maison"))) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_preposition_wrong_choice", "place_devant_derriere_confusion"], "Derrière oznacza „za”, a devant „przed”.");
  }
  if (expected.includes("à côté de l'école") && normalizedAnswer.includes("à côté de école")) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_expression_wrong_de_elision", "place_a_cote_de_error"], "Przed école zapisujemy l’: à côté de l’école.");
  }
  if (expected.includes("à côté de l'école") && (normalizedAnswer.includes("à côté l'école") || normalizedAnswer === "à côté")) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_expression_missing_de", "place_a_cote_de_error"], "Wyrażenie à côté de wymaga członu de.");
  }
  if (expected.includes("près de") && (normalizedAnswer === "près" || normalizedAnswer.includes("près la gare"))) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_expression_missing_de", "place_pres_de_error"], "Wyrażenie près de wymaga członu de.");
  }
  if (expected.includes("loin de") && (normalizedAnswer === "loin" || normalizedAnswer.includes("loin la maison"))) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_expression_missing_de", "place_loin_de_error"], "Wyrażenie loin de wymaga członu de.");
  }
  if (expected.includes("chez moi") && normalizedAnswer.includes("chez maison")) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_preposition_wrong_choice", "place_chez_error"], "W kontrolowanym zwrocie mówimy chez moi: „u siebie”.");
  }
  if (expected.includes("est sur la table") && normalizedAnswer.includes("le livre sur la table") && !normalizedAnswer.includes("est")) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_sentence_missing_etre"], "Zdanie o położeniu potrzebuje odmienionego être: Le livre est sur la table.");
  }
  if (expected.includes("à la maison") && normalizedAnswer.includes("dans la maison")) {
    return placeErrorResult(exercise, userAnswer, normalizedAnswer, ["place_preposition_wrong_choice"], "W tym ustalonym zwrocie używamy à la maison.");
  }
  return null;
}

function countryCityErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "countries-cities-prepositions",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "countries-cities-prepositions",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseCountriesCitiesPrepositions(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("countries-cities-prepositions")) return null;
  const categoryRules = {
    city: {
      expected: "à",
      tag: "city_preposition_a_required",
      explanation: "Przed miastem w tym kontrolowanym zakresie używamy à."
    },
    feminine_country: {
      expected: "en",
      tag: "feminine_country_en_required",
      explanation: "Przed krajem żeńskim z kontrolowanej listy używamy en."
    },
    masculine_country: {
      expected: "au",
      tag: "masculine_country_au_required",
      explanation: "Przed krajem męskim z kontrolowanej listy używamy au."
    },
    plural_country: {
      expected: "aux",
      tag: "plural_country_aux_required",
      explanation: "Przed nazwą kraju w liczbie mnogiej używamy aux."
    }
  };
  const rule = categoryRules[exercise.countryCityCategory];
  const place = normalizeAnswer(exercise.countryCityPlace || "");
  if (!rule || !place) return null;
  const forms = ["à", "en", "au", "aux"];
  const usedForm = forms.find((form) => normalizedAnswer === form || normalizedAnswer.includes(`${form} ${place}`));
  if (usedForm && usedForm !== rule.expected) {
    return countryCityErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["country_city_preposition_wrong_choice", rule.tag],
      rule.explanation
    );
  }
  if (normalizedAnswer.includes(place) && !usedForm) {
    return countryCityErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["country_city_preposition_missing", rule.tag],
      rule.explanation
    );
  }
  return null;
}

function allerErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "aller",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "aller-present-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseAller(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("aller")) return null;
  const forms = {
    je: { form: "vais", tag: "aller_je_vais_error" },
    tu: { form: "vas", tag: "aller_tu_vas_error" },
    il: { form: "va", tag: "aller_il_va_error" },
    elle: { form: "va", tag: "aller_il_va_error" },
    on: { form: "va", tag: "aller_il_va_error" },
    nous: { form: "allons", tag: "aller_nous_allons_error" },
    vous: { form: "allez", tag: "aller_vous_allez_error" },
    ils: { form: "vont", tag: "aller_ils_vont_error" },
    elles: { form: "vont", tag: "aller_ils_vont_error" }
  };
  const subject = normalizeAnswer(exercise.allerSubject || "");
  const rule = forms[subject];
  const knownForms = ["vais", "vas", "va", "allons", "allez", "vont"];
  const usedForm = knownForms.find((form) =>
    normalizedAnswer === form || new RegExp(`(?:^|\\s)${subject}\\s+${form}(?:\\s|$)`, "u").test(normalizedAnswer)
  );
  if (rule && usedForm && usedForm !== rule.form) {
    return allerErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["aller_wrong_form", rule.tag],
      `Forma aller musi pasować do osoby ${subject}: ${subject} ${rule.form}.`
    );
  }
  if (/\b(?:vais|vas|va|allons|allez|vont)\s+[a-zàâçéèêëîïôùûüœ-]+er\b/u.test(normalizedAnswer)) {
    return allerErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["aller_futur_proche_confusion"],
      "W tej lekcji po aller podajemy miejsce, a nie bezokolicznik."
    );
  }
  if (normalizeAnswer(exercise.expectedAnswer).includes("à la maison") &&
      /\bvais\s+(?:la\s+)?maison\b/u.test(normalizedAnswer)) {
    return allerErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["aller_missing_place_preposition"],
      "Po aller przed tym miejscem potrzebujesz poznanej frazy miejsca: à la maison."
    );
  }
  const wrongPlacePatterns = [
    /\bau maison\b/u,
    /(?:^|\s)à le école(?:\s|$)/u,
    /(?:^|\s)à le cinéma(?:\s|$)/u,
    /(?:^|\s)à les toilettes(?:\s|$)/u
  ];
  if (wrongPlacePatterns.some((pattern) => pattern.test(normalizedAnswer))) {
    return allerErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["aller_wrong_place_contraction"],
      "Forma aller jest połączona z miejscem przez wcześniej poznaną poprawną frazę."
    );
  }
  return null;
}

function faireErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "faire",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "faire-present-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseFaire(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("faire")) return null;
  const forms = {
    je: { form: "fais", tag: "faire_je_fais_error" },
    tu: { form: "fais", tag: "faire_tu_fais_error" },
    il: { form: "fait", tag: "faire_il_fait_error" },
    elle: { form: "fait", tag: "faire_il_fait_error" },
    on: { form: "fait", tag: "faire_il_fait_error" },
    nous: { form: "faisons", tag: "faire_nous_faisons_error" },
    vous: { form: "faites", tag: "faire_vous_faites_error" },
    ils: { form: "font", tag: "faire_ils_font_error" },
    elles: { form: "font", tag: "faire_ils_font_error" }
  };
  const subject = normalizeAnswer(exercise.faireSubject || "");
  const rule = forms[subject];
  const knownForms = ["fais", "fait", "faisons", "faites", "font", "faisez", "faison"];
  const usedForm = knownForms.find((form) =>
    normalizedAnswer === form || new RegExp(`(?:^|\\s)${subject}\\s+${form}(?:\\s|$)`, "u").test(normalizedAnswer)
  );
  if (rule && usedForm && usedForm !== rule.form) {
    return faireErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["faire_wrong_form", rule.tag],
      `Forma faire musi pasować do osoby ${subject}: ${subject} ${rule.form}.`
    );
  }
  const noun = normalizeAnswer(exercise.faireObject || "");
  const requiredArticle = normalizeAnswer(exercise.faireArticle || "");
  if (!noun || !requiredArticle) return null;
  const nounPattern = noun.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!new RegExp(`(?:^|\\s)${nounPattern}(?=\\s|$)`, "u").test(normalizedAnswer)) return null;
  const article = normalizedAnswer.match(new RegExp(`(?:^|\\s)(un|une|des)\\s+${nounPattern}(?=\\s|$)`, "u"))?.[1] || null;
  if (!article) {
    return faireErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["faire_missing_article"],
      "W kontrolowanym zdaniu z faire przed rzeczownikiem potrzebujesz rodzajnika."
    );
  }
  if (article !== requiredArticle) {
    const tag = requiredArticle === "des" || article === "des"
      ? "faire_wrong_article_number"
      : "faire_wrong_article_gender";
    return faireErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      [tag],
      "Dobierz rodzajnik do rodzaju i liczby rzeczownika po faire."
    );
  }
  return null;
}

function modalErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "modal-verbs",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "modal-verbs-present-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseModalVerbs(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("modal-verbs")) return null;
  const forms = {
    pouvoir: { je: "peux", tu: "peux", il: "peut", elle: "peut", on: "peut", nous: "pouvons", vous: "pouvez", ils: "peuvent", elles: "peuvent" },
    vouloir: { je: "veux", tu: "veux", il: "veut", elle: "veut", on: "veut", nous: "voulons", vous: "voulez", ils: "veulent", elles: "veulent" },
    devoir: { je: "dois", tu: "dois", il: "doit", elle: "doit", on: "doit", nous: "devons", vous: "devez", ils: "doivent", elles: "doivent" }
  };
  const lemma = normalizeAnswer(exercise.modalLemma || "");
  const subject = normalizeAnswer(exercise.modalSubject || "");
  const correctForm = forms[lemma]?.[subject];
  const lemmaTag = `${lemma}_wrong_form`;
  const knownForms = forms[lemma] ? [...new Set(Object.values(forms[lemma]))] : [];
  const usedForm = knownForms.find((form) =>
    normalizedAnswer === form || new RegExp(`(?:^|\\s)${subject}\\s+${form}(?:\\s|$)`, "u").test(normalizedAnswer)
  );
  if (correctForm && usedForm && usedForm !== correctForm) {
    return modalErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["modal_wrong_form", lemmaTag, "modal_subject_form_mismatch"],
      `Forma ${lemma} musi pasować do osoby ${subject}: ${subject} ${correctForm}.`
    );
  }
  const infinitive = normalizeAnswer(exercise.modalInfinitive || "");
  if (!infinitive || !correctForm) return null;
  const correctModalPattern = new RegExp(`(?:^|\\s)${subject}\\s+${correctForm}(?:\\s|$)`, "u");
  if (!correctModalPattern.test(normalizedAnswer)) return null;
  const incorrectSecondForms = {
    parler: ["parle", "parles", "parlons", "parlez", "parlent", "parleres"],
    travailler: ["travaille", "travailles", "travaillons", "travaillez", "travaillent"],
    regarder: ["regarde", "regardes", "regardons", "regardez", "regardent"],
    "étudier": ["étudie", "étudies", "étudions", "étudiez", "étudient"]
  };
  if ((incorrectSecondForms[infinitive] || []).some((form) =>
    new RegExp(`(?:^|\\s)${form}(?:\\s|$)`, "u").test(normalizedAnswer)
  )) {
    return modalErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["modal_infinitive_required", "modal_conjugated_second_verb"],
      `Po ${lemma} drugi czasownik pozostaje w bezokoliczniku: ${infinitive}.`
    );
  }
  if (!new RegExp(`(?:^|\\s)${infinitive}(?:\\s|$)`, "u").test(normalizedAnswer)) {
    return modalErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["modal_infinitive_required", "modal_missing_infinitive"],
      `Po ${lemma} potrzebny jest bezokolicznik: ${infinitive}.`
    );
  }
  return null;
}

function reflexiveErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "reflexive-verbs",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "reflexive-verbs-present-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseReflexiveVerbs(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("reflexive-verbs")) return null;
  const forms = {
    laver: {
      je: ["me", "lave"], tu: ["te", "laves"], il: ["se", "lave"], elle: ["se", "lave"], on: ["se", "lave"],
      nous: ["nous", "lavons"], vous: ["vous", "lavez"], ils: ["se", "lavent"], elles: ["se", "lavent"]
    },
    lever: {
      je: ["me", "lève"], tu: ["te", "lèves"], il: ["se", "lève"], elle: ["se", "lève"], on: ["se", "lève"],
      nous: ["nous", "levons"], vous: ["vous", "levez"], ils: ["se", "lèvent"], elles: ["se", "lèvent"]
    },
    coucher: {
      je: ["me", "couche"], tu: ["te", "couches"], il: ["se", "couche"], elle: ["se", "couche"], on: ["se", "couche"],
      nous: ["nous", "couchons"], vous: ["vous", "couchez"], ils: ["se", "couchent"], elles: ["se", "couchent"]
    },
    appeler: {
      je: ["m'", "appelle"], tu: ["t'", "appelles"], il: ["s'", "appelle"], elle: ["s'", "appelle"], on: ["s'", "appelle"],
      nous: ["nous", "appelons"], vous: ["vous", "appelez"], ils: ["s'", "appellent"], elles: ["s'", "appellent"]
    }
  };
  const verb = normalizeAnswer(exercise.reflexiveVerb || "");
  const subject = normalizeAnswer(exercise.reflexiveSubject || "");
  const rule = forms[verb]?.[subject];
  if (!rule || !normalizedAnswer.startsWith(`${subject} `)) return null;
  const [correctPronoun, correctVerb] = rule;
  const verbTag = {
    laver: "reflexive_laver_error",
    lever: "reflexive_lever_error",
    coucher: "reflexive_coucher_error",
    appeler: "reflexive_appeler_spelling_error"
  }[verb];
  const afterSubject = normalizedAnswer.slice(subject.length + 1);

  if (verb === "appeler" && /^(?:me|te|se)\s+appell/u.test(afterSubject)) {
    return reflexiveErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["reflexive_elision_missing"],
      "Przed samogłoską me, te i se skracają się do m', t' lub s'."
    );
  }

  const candidatePronoun = afterSubject.match(/^(m'|t'|s'|me|te|se|nous|vous)(?:\s|(?=appel))/u)?.[1] || null;
  if (!candidatePronoun) {
    return reflexiveErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["reflexive_pronoun_missing"],
      "Czasownik zwrotny wymaga zaimka zwrotnego przed odmienioną formą."
    );
  }
  if (candidatePronoun !== correctPronoun) {
    return reflexiveErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["reflexive_pronoun_wrong", "reflexive_subject_pronoun_mismatch"],
      `Zaimek zwrotny musi pasować do podmiotu ${subject}.`
    );
  }

  const afterPronoun = correctPronoun.endsWith("'")
    ? afterSubject.slice(correctPronoun.length)
    : afterSubject.slice(correctPronoun.length).trimStart();
  const candidateVerb = afterPronoun.split(/\s/u)[0] || "";
  if (candidateVerb && candidateVerb !== correctVerb) {
    const tags = ["reflexive_wrong_verb_form", verbTag];
    if (candidateVerb === verb || candidateVerb === `${verb}r`) tags.push("reflexive_infinitive_used");
    return reflexiveErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      tags,
      `Odmień czasownik zwrotny do podmiotu ${subject}; poprawna forma czasownika to ${correctVerb}.`
    );
  }
  return null;
}

function progressiveErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "present-progressive",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "present-progressive-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnosePresentProgressive(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("present-progressive")) return null;
  const subject = normalizeAnswer(exercise.progressiveSubject || "");
  const infinitive = normalizeAnswer(exercise.progressiveInfinitive || "");
  const etreForms = {
    je: "suis", tu: "es", il: "est", elle: "est", on: "est",
    nous: "sommes", vous: "êtes", ils: "sont", elles: "sont"
  };
  const correctEtre = etreForms[subject];
  if (!subject || !infinitive || !correctEtre || !normalizedAnswer.startsWith(`${subject} `)) return null;
  const knownEtre = [...new Set(Object.values(etreForms))];
  const usedEtre = knownEtre.find((form) =>
    new RegExp(`^${subject}\\s+${form}(?:\\s|$)`, "u").test(normalizedAnswer)
  );
  if (usedEtre && usedEtre !== correctEtre) {
    return progressiveErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["present_progressive_wrong_etre"],
      `Forma être musi pasować do osoby ${subject}: ${subject} ${correctEtre}.`
    );
  }
  if (!usedEtre) return null;
  if (!new RegExp(`^${subject}\\s+${correctEtre}\\s+en\\s+train(?:\\s|$)`, "u").test(normalizedAnswer)) {
    return progressiveErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["present_progressive_missing_en_train", "present_progressive_word_order_error"],
      "Présent progressif wymaga stałej ramy être + en train de/d' + bezokolicznik."
    );
  }
  if (infinitive === "étudier" && /\ben\s+train\s+de\s+étudier\b/u.test(normalizedAnswer)) {
    return progressiveErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["present_progressive_de_elision_required"],
      "Przed samogłoską de skraca się do d': en train d'étudier."
    );
  }
  if (infinitive !== "étudier" && new RegExp(`\\ben\\s+train\\s+d'${infinitive}\\b`, "u").test(normalizedAnswer)) {
    return progressiveErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["present_progressive_wrong_elision"],
      `Przed ${infinitive} używamy pełnego de, ponieważ czasownik zaczyna się spółgłoską.`
    );
  }
  const requiredJoiner = infinitive === "étudier" ? "d'" : "de ";
  const correctFrame = `en train ${requiredJoiner}${infinitive}`;
  if (!normalizedAnswer.includes(correctFrame)) {
    const secondForms = {
      parler: ["parle", "parles", "parlons", "parlez", "parlent"],
      travailler: ["travaille", "travailles", "travaillons", "travaillez", "travaillent"],
      regarder: ["regarde", "regardes", "regardons", "regardez", "regardent"],
      "étudier": ["étudie", "étudies", "étudions", "étudiez", "étudient"]
    }[infinitive] || [];
    if (secondForms.some((form) => normalizedAnswer.includes(`en train ${requiredJoiner}${form}`))) {
      return progressiveErrorResult(
        exercise,
        userAnswer,
        normalizedAnswer,
        ["present_progressive_infinitive_required", "present_progressive_conjugated_second_verb"],
        `Po en train de/d' drugi czasownik pozostaje w bezokoliczniku: ${infinitive}.`
      );
    }
    if (normalizedAnswer.includes(`en train ${infinitive}`)) {
      return progressiveErrorResult(
        exercise,
        userAnswer,
        normalizedAnswer,
        ["present_progressive_missing_de"],
        "Po en train potrzebujesz de albo d' przed bezokolicznikiem."
      );
    }
  }
  return null;
}

function futurProcheErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "futur-proche",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "futur-proche-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseFuturProche(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("futur-proche")) return null;
  const subject = normalizeAnswer(exercise.futureSubject || "");
  const infinitive = normalizeAnswer(exercise.futureInfinitive || "");
  const allerForms = {
    je: "vais", tu: "vas", il: "va", elle: "va", on: "va",
    nous: "allons", vous: "allez", ils: "vont", elles: "vont"
  };
  const correctAller = allerForms[subject];
  if (!subject || !infinitive || !correctAller || !normalizedAnswer.startsWith(`${subject} `)) return null;
  if (/\ben\s+train\s+de\b|\ben\s+train\s+d'/u.test(normalizedAnswer)) {
    return futurProcheErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["futur_proche_confused_with_present_progressive", "futur_proche_wrong_structure"],
      "Futur proche używa aller + bezokolicznik, nie être en train de."
    );
  }
  const knownAller = [...new Set(Object.values(allerForms)), "va", "vas", "vais", "vont", "allez", "allons"];
  const usedAller = knownAller.find((form) =>
    new RegExp(`^${subject}\\s+${form}(?:\\s|$)`, "u").test(normalizedAnswer)
  );
  if (!usedAller) {
    return futurProcheErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["futur_proche_wrong_structure"],
      "Futur proche wymaga: podmiot + odmienione aller + bezokolicznik."
    );
  }
  if (usedAller !== correctAller) {
    return futurProcheErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["futur_proche_wrong_aller", "futur_proche_aller_subject_mismatch"],
      `Forma aller musi pasować do osoby ${subject}: ${subject} ${correctAller}.`
    );
  }
  const afterAller = normalizedAnswer.replace(new RegExp(`^${subject}\\s+${correctAller}\\s*`, "u"), "").trim();
  if (!afterAller) {
    return futurProcheErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["futur_proche_missing_infinitive", "futur_proche_infinitive_required"],
      `Po ${correctAller} potrzebny jest bezokolicznik: ${infinitive}.`
    );
  }
  if (/^(?:à|a|au|aux|en|chez)\b/u.test(afterAller)) {
    return futurProcheErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["futur_proche_confused_with_aller_motion", "futur_proche_missing_infinitive"],
      "Tu aller nie opisuje ruchu do miejsca; po nim ma stać bezokolicznik."
    );
  }
  const secondForms = {
    parler: ["parle", "parles", "parlons", "parlez", "parlent"],
    travailler: ["travaille", "travailles", "travaillons", "travaillez", "travaillent"],
    regarder: ["regarde", "regardes", "regardons", "regardez", "regardent"],
    "étudier": ["étudie", "étudies", "étudions", "étudiez", "étudient"]
  }[infinitive] || [];
  if (secondForms.some((form) => new RegExp(`^${form}(?:\\s|$)`, "u").test(afterAller))) {
    return futurProcheErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["futur_proche_infinitive_required", "futur_proche_conjugated_second_verb"],
      `Po aller drugi czasownik pozostaje w bezokoliczniku: ${infinitive}.`
    );
  }
  if (!new RegExp(`^${infinitive}(?:\\s|$)`, "u").test(afterAller)) {
    return futurProcheErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["futur_proche_missing_infinitive", "futur_proche_infinitive_required"],
      `Po aller potrzebny jest kontrolowany bezokolicznik: ${infinitive}.`
    );
  }
  return null;
}

function passeRecentErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "passe-recent",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "passe-recent-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnosePasseRecent(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("passe-recent")) return null;
  const subject = normalizeAnswer(exercise.recentSubject || "");
  const infinitive = normalizeAnswer(exercise.recentInfinitive || "");
  const venirForms = {
    je: "viens", tu: "viens", il: "vient", elle: "vient", on: "vient",
    nous: "venons", vous: "venez", ils: "viennent", elles: "viennent"
  };
  const correctVenir = venirForms[subject];
  if (!subject || !infinitive || !correctVenir || !normalizedAnswer.startsWith(`${subject} `)) return null;
  if (/\b(?:vais|vas|va|allons|allez|vont)\b/u.test(normalizedAnswer)) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_confused_with_futur_proche", "passe_recent_wrong_structure"],
      "Passé récent używa venir + de/d' + bezokolicznik, nie aller + bezokolicznik."
    );
  }
  const knownVenir = [...new Set(Object.values(venirForms)), "vient", "viens", "venons", "venez", "viennent"];
  const usedVenir = knownVenir.find((form) =>
    new RegExp(`^${subject}\\s+${form}(?:\\s|$)`, "u").test(normalizedAnswer)
  );
  if (!usedVenir) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_wrong_structure", "passe_recent_wrong_venir"],
      "Passé récent wymaga: podmiot + odmienione venir + de/d' + bezokolicznik."
    );
  }
  if (usedVenir !== correctVenir) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_wrong_venir", "passe_recent_venir_subject_mismatch"],
      `Forma venir musi pasować do osoby ${subject}: ${subject} ${correctVenir}.`
    );
  }
  const afterVenir = normalizedAnswer.replace(new RegExp(`^${subject}\\s+${correctVenir}\\s*`, "u"), "").trim();
  if (!afterVenir) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_missing_infinitive", "passe_recent_infinitive_required"],
      `Po ${correctVenir} potrzebujesz de/d' i bezokolicznika: ${infinitive}.`
    );
  }
  if (infinitive === "étudier" && /^de\s+étudier\b/u.test(afterVenir)) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_de_elision_required"],
      "Przed samogłoską de skraca się do d': vient d'étudier."
    );
  }
  if (infinitive !== "étudier" && new RegExp(`^d'${infinitive}\\b`, "u").test(afterVenir)) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_wrong_elision"],
      `Przed ${infinitive} używamy pełnego de, ponieważ czasownik zaczyna się spółgłoską.`
    );
  }
  if (!/^(?:de\s+|d')/u.test(afterVenir)) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_missing_de"],
      "Po venir potrzebujesz de albo d' przed bezokolicznikiem."
    );
  }
  const requiredPrefix = infinitive === "étudier" ? "d'" : "de ";
  const secondForms = {
    parler: ["parle", "parles", "parlons", "parlez", "parlent"],
    travailler: ["travaille", "travailles", "travaillons", "travaillez", "travaillent"],
    regarder: ["regarde", "regardes", "regardons", "regardez", "regardent"],
    "étudier": ["étudie", "étudies", "étudions", "étudiez", "étudient"]
  }[infinitive] || [];
  if (secondForms.some((form) => new RegExp(`^${requiredPrefix}${form}(?:\\s|$)`, "u").test(afterVenir))) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_infinitive_required", "passe_recent_conjugated_second_verb"],
      `Po venir de/d' drugi czasownik pozostaje w bezokoliczniku: ${infinitive}.`
    );
  }
  if (!new RegExp(`^${requiredPrefix}${infinitive}(?:\\s|$)`, "u").test(afterVenir)) {
    return passeRecentErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_recent_missing_infinitive", "passe_recent_infinitive_required"],
      `Po venir de/d' potrzebny jest kontrolowany bezokolicznik: ${infinitive}.`
    );
  }
  return null;
}

function imperativeErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "imperatif",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "imperatif-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseImperatif(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("imperatif")) return null;
  const person = normalizeAnswer(exercise.imperativePerson || "");
  const verb = normalizeAnswer(exercise.imperativeVerb || "");
  const forms = {
    parler: { tu: "parle", nous: "parlons", vous: "parlez" },
    regarder: { tu: "regarde", nous: "regardons", vous: "regardez" },
    travailler: { tu: "travaille", nous: "travaillons", vous: "travaillez" },
    "étudier": { tu: "étudie", nous: "étudions", vous: "étudiez" },
    aller: { tu: "va", nous: "allons", vous: "allez" },
    faire: { tu: "fais", nous: "faisons", vous: "faites" },
    "être": { tu: "sois", nous: "soyons", vous: "soyez" },
    avoir: { tu: "aie", nous: "ayons", vous: "ayez" }
  };
  const correctForm = forms[verb]?.[person];
  if (!person || !verb || !correctForm) return null;
  if (/^(?:tu|nous|vous)\s+/u.test(normalizedAnswer)) {
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["imperative_subject_pronoun_used"],
      "W trybie rozkazującym nie używamy zaimka osoby przed czasownikiem."
    );
  }
  if (person === "tu" && ["parler", "regarder", "travailler", "étudier"].includes(verb)) {
    const tuWithS = {
      parler: "parles",
      regarder: "regardes",
      travailler: "travailles",
      "étudier": "étudies"
    }[verb];
    if (new RegExp(`^${tuWithS}(?:\\s|$)`, "u").test(normalizedAnswer)) {
      return imperativeErrorResult(
        exercise,
        userAnswer,
        normalizedAnswer,
        ["imperative_er_tu_s_not_dropped", "imperative_wrong_form"],
        "Dla regularnych czasowników -er forma tu w impératif zwykle traci końcowe -s."
      );
    }
  }
  if (verb === "aller" && /^vas(?:\s|$)/u.test(normalizedAnswer)) {
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["imperative_aller_wrong_form", "imperative_er_tu_s_not_dropped", "imperative_irregular_wrong_form"],
      "W rozkazie od aller dla tu używamy va, nie vas."
    );
  }
  if (verb === "faire" && /^faisez(?:\s|$)/u.test(normalizedAnswer)) {
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["imperative_faire_wrong_form", "imperative_irregular_wrong_form"],
      "Faire ma nieregularne formy rozkazujące: fais, faisons, faites."
    );
  }
  if (verb === "être" && /^(?:soisons|soyezes)(?:\s|$)/u.test(normalizedAnswer)) {
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["imperative_etre_wrong_form", "imperative_irregular_wrong_form"],
      "Être ma nieregularne formy rozkazujące: sois, soyons, soyez."
    );
  }
  if (verb === "avoir" && /^(?:aies|ayes|avez)(?:\s|$)/u.test(normalizedAnswer)) {
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["imperative_avoir_wrong_form", "imperative_irregular_wrong_form"],
      "Avoir ma nieregularne formy rozkazujące: aie, ayons, ayez."
    );
  }
  if (/^va\s+maison\b/u.test(normalizedAnswer)) {
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["imperative_wrong_place_contraction"],
      "Po va z miejscem potrzebna jest pełna fraza: à la maison."
    );
  }
  if (/^allez\s+(?:à|a)\s+le\s+(?:café|cafe)(?:\s|$)/u.test(normalizedAnswer)) {
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["imperative_wrong_place_contraction"],
      "Przed le café używamy formy ściągniętej au café."
    );
  }
  if (/^fais\s+exercice\b|^faites\s+photo\b/u.test(normalizedAnswer)) {
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["imperative_missing_article"],
      "Przed rzeczownikiem potrzebny jest rodzajnik: un exercice, une photo."
    );
  }
  if (!new RegExp(`^${correctForm}(?:\\s|$)`, "u").test(normalizedAnswer)) {
    const irregularTag = ["aller", "faire", "être", "avoir"].includes(verb) ? "imperative_irregular_wrong_form" : "imperative_wrong_form";
    const verbTag = {
      aller: "imperative_aller_wrong_form",
      faire: "imperative_faire_wrong_form",
      "être": "imperative_etre_wrong_form",
      avoir: "imperative_avoir_wrong_form"
    }[verb] || "imperative_wrong_form";
    return imperativeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      [verbTag, irregularTag, "imperative_wrong_form"],
      `Forma rozkazująca musi pasować do osoby ${person}: ${correctForm}.`
    );
  }
  return null;
}

function passeComposeErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "passe-compose",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "passe-compose-avoir-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnosePasseCompose(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("passe-compose")) return null;
  const subject = normalizeAnswer(exercise.compoundSubject || "");
  const verb = normalizeAnswer(exercise.compoundVerb || "");
  const avoirForms = {
    je: "ai", tu: "as", il: "a", elle: "a", on: "a",
    nous: "avons", vous: "avez", ils: "ont", elles: "ont"
  };
  const participles = {
    parler: "parlé",
    travailler: "travaillé",
    regarder: "regardé",
    "étudier": "étudié",
    aimer: "aimé",
    habiter: "habité"
  };
  const presentForms = {
    parler: ["parle", "parles", "parlons", "parlez", "parlent"],
    travailler: ["travaille", "travailles", "travaillons", "travaillez", "travaillent"],
    regarder: ["regarde", "regardes", "regardons", "regardez", "regardent"],
    "étudier": ["étudie", "étudies", "étudions", "étudiez", "étudient"],
    aimer: ["aime", "aimes", "aimons", "aimez", "aiment"],
    habiter: ["habite", "habites", "habitons", "habitez", "habitent"]
  };
  const correctAvoir = avoirForms[subject];
  const correctParticiple = participles[verb];
  if (!subject || !verb || !correctAvoir || !correctParticiple) return null;

  if (subject === "je" && /^je\s+ai\b/u.test(normalizedAnswer)) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_je_ai_elision", "passe_compose_wrong_structure"],
      "Przed ai używamy elizji: j’ai, nie je ai."
    );
  }
  if (/^(?:je|j'|tu|il|elle|on|nous|vous|ils|elles)\s+(?:suis|es|est|sommes|êtes|sont)\b/u.test(normalizedAnswer)) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_wrong_auxiliary_etre"],
      "Ten moduł ćwiczy passé composé z avoir, nie z être."
    );
  }

  const subjectPrefix = subject === "je" ? "j'" : `${subject} `;
  const expectedStart = `${subjectPrefix}${correctAvoir}`;
  const beginsWithSubject = subject === "je"
    ? /^j'\b|^je\s/u.test(normalizedAnswer)
    : normalizedAnswer.startsWith(`${subject} `);
  if (!beginsWithSubject && new RegExp(`^${correctParticiple}(?:\\s|$)`, "u").test(normalizedAnswer)) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_missing_auxiliary"],
      "Passé composé wymaga odmienionego avoir przed participe passé."
    );
  }

  const usedAvoirForms = ["ai", "as", "a", "avons", "avez", "ont"];
  const usedAvoir = usedAvoirForms.find((form) => {
    if (subject === "je") return new RegExp(`^(?:j'|je\\s+)${form}(?:\\s|$)`, "u").test(normalizedAnswer);
    return new RegExp(`^${subject}\\s+${form}(?:\\s|$)`, "u").test(normalizedAnswer);
  });
  if (!usedAvoir) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_missing_auxiliary"],
      "Passé composé wymaga: podmiot + avoir w présent + participe passé."
    );
  }
  if (usedAvoir !== correctAvoir) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_wrong_avoir", "passe_compose_auxiliary_subject_mismatch"],
      `Forma avoir musi pasować do osoby: ${expectedStart}.`
    );
  }

  const afterAvoir = normalizedAnswer.replace(new RegExp(`^${subject === "je" ? "(?:j'|je\\s+)" : `${subject}\\s+`}${correctAvoir}\\s*`, "u"), "").trim();
  if (!afterAvoir) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_participle_required"],
      `Po avoir potrzebujesz participe passé: ${correctParticiple}.`
    );
  }
  if (new RegExp(`^${verb}(?:\\s|$)`, "u").test(afterAvoir)) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_participle_required", "passe_compose_regular_er_participle_error"],
      `Po avoir nie używamy bezokolicznika ${verb}, tylko participe passé: ${correctParticiple}.`
    );
  }
  if ((presentForms[verb] || []).some((form) => new RegExp(`^${form}(?:\\s|$)`, "u").test(afterAvoir))) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_participle_required", "passe_compose_conjugated_second_verb"],
      `Po avoir drugi czasownik ma formę participe passé: ${correctParticiple}.`
    );
  }
  if (!new RegExp(`^${correctParticiple}(?:\\s|$)`, "u").test(afterAvoir)) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_regular_er_participle_error", "passe_compose_participle_required"],
      `Dla regularnego czasownika -er użyj participe passé z -é: ${correctParticiple}.`
    );
  }
  if (/regardé\s+(?:film|voiture)\b|aimé\s+café\b/u.test(afterAvoir)) {
    return passeComposeErrorResult(
      exercise,
      userAnswer,
      normalizedAnswer,
      ["passe_compose_missing_article"],
      "Po czasowniku zachowaj potrzebny rodzajnik przy rzeczowniku."
    );
  }
  return null;
}

function imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, errorTags, explanationPl) {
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
    errorTag: errorTags[0],
    structuredDiagnosis: buildDiagnosis(exercise, userAnswer, {
      errorType: errorTags[0],
      targetGrammar: "imparfait",
      wrongFragment: userAnswer,
      correctFragment: exercise.expectedAnswer,
      shortRulePl: explanationPl,
      allowedExplanationPl: explanationPl,
      examples: [exercise.expectedAnswer]
    }),
    debug: {
      normalizedAnswer,
      expectedNormalized: normalizeAnswer(exercise.expectedAnswer),
      matchedRule: "imparfait-controlled",
      matchedError: errorTags[0]
    }
  });
}

function diagnoseImparfait(exercise, userAnswer, normalizedAnswer) {
  if (!(exercise.targetGrammar || []).includes("imparfait")) return null;
  const subject = normalizeAnswer(exercise.imparfaitSubject || "");
  const verb = normalizeAnswer(exercise.imparfaitVerb || "");
  const forms = {
    parler: { je: "parlais", tu: "parlais", il: "parlait", elle: "parlait", on: "parlait", nous: "parlions", vous: "parliez", ils: "parlaient", elles: "parlaient" },
    travailler: { je: "travaillais", tu: "travaillais", il: "travaillait", elle: "travaillait", on: "travaillait", nous: "travaillions", vous: "travailliez", ils: "travaillaient", elles: "travaillaient" },
    regarder: { je: "regardais", tu: "regardais", il: "regardait", elle: "regardait", on: "regardait", nous: "regardions", vous: "regardiez", ils: "regardaient", elles: "regardaient" },
    "étudier": { je: "étudiais", tu: "étudiais", il: "étudiait", elle: "étudiait", on: "étudiait", nous: "étudiions", vous: "étudiiez", ils: "étudiaient", elles: "étudiaient" },
    avoir: { je: "avais", tu: "avais", il: "avait", elle: "avait", on: "avait", nous: "avions", vous: "aviez", ils: "avaient", elles: "avaient" },
    faire: { je: "faisais", tu: "faisais", il: "faisait", elle: "faisait", on: "faisait", nous: "faisions", vous: "faisiez", ils: "faisaient", elles: "faisaient" },
    "être": { je: "étais", tu: "étais", il: "était", elle: "était", on: "était", nous: "étions", vous: "étiez", ils: "étaient", elles: "étaient" }
  };
  const presentForms = {
    parler: { je: "parle", tu: "parles", il: "parle", elle: "parle", on: "parle", nous: "parlons", vous: "parlez", ils: "parlent", elles: "parlent" },
    travailler: { je: "travaille", tu: "travailles", il: "travaille", elle: "travaille", on: "travaille", nous: "travaillons", vous: "travaillez", ils: "travaillent", elles: "travaillent" },
    regarder: { je: "regarde", tu: "regardes", il: "regarde", elle: "regarde", on: "regarde", nous: "regardons", vous: "regardez", ils: "regardent", elles: "regardent" },
    "étudier": { je: "étudie", tu: "étudies", il: "étudie", elle: "étudie", on: "étudie", nous: "étudions", vous: "étudiez", ils: "étudient", elles: "étudient" },
    avoir: { je: "ai", tu: "as", il: "a", elle: "a", on: "a", nous: "avons", vous: "avez", ils: "ont", elles: "ont" },
    faire: { je: "fais", tu: "fais", il: "fait", elle: "fait", on: "fait", nous: "faisons", vous: "faites", ils: "font", elles: "font" },
    "être": { je: "suis", tu: "es", il: "est", elle: "est", on: "est", nous: "sommes", vous: "êtes", ils: "sont", elles: "sont" }
  };
  const correctForm = forms[verb]?.[subject];
  if (!subject || !verb || !correctForm) return null;

  const isCloze = ["cloze", "multiple_choice"].includes(exercise.type) && !normalizeAnswer(exercise.expectedAnswer).includes(" ");
  const answerForm = isCloze ? normalizedAnswer : normalizedAnswer.replace(new RegExp(`^(?:j'|je\\s+|${subject}\\s+)`, "u"), "").split(/\s+/)[0];

  if (subject === "je" && /^je\s+[ée]t/u.test(normalizedAnswer)) {
    return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, ["imparfait_je_elision_error"], "Przed samogłoską je skraca się do j’: j’étais.");
  }
  if (subject === "je" && /^je\s+avais\b/u.test(normalizedAnswer)) {
    return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, ["imparfait_je_elision_error"], "Przed avais używamy elizji: j’avais, nie je avais.");
  }
  if (!isCloze && subject === "je" && !/^j'|^je\s/u.test(normalizedAnswer)) {
    return null;
  }
  if (!isCloze && subject !== "je" && !normalizedAnswer.startsWith(`${subject} `)) return null;

  const present = presentForms[verb]?.[subject];
  if (answerForm === present) {
    return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, ["imparfait_present_used", "imparfait_wrong_tense"], "Tu używasz présent, a ćwiczenie wymaga imparfait.");
  }
  if (verb === "être" && /^(?:était|étais|étions|étiez|étaient|etait|etais|etions|etiez|etaient)$/u.test(stripAccents(answerForm))) {
    if (answerForm !== correctForm) {
      return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, ["imparfait_etre_irregular_error", "imparfait_subject_ending_mismatch"], `Forma être musi pasować do osoby: ${correctForm}.`);
    }
  }
  if (verb === "avoir" && /^(?:ai|as|a|avons|avez|ont|avais|avait|avions|aviez|avaient)$/u.test(answerForm) && answerForm !== correctForm) {
    const tag = Object.values(presentForms.avoir).includes(answerForm) ? "imparfait_present_used" : "imparfait_avoir_error";
    return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, [tag, "imparfait_avoir_error"], `Avoir w imparfait musi pasować do osoby: ${correctForm}.`);
  }
  if (verb === "faire" && /^(?:fais|fait|faisons|faites|font|faisais|faisait|faisions|faisiez|faisaient)$/u.test(answerForm) && answerForm !== correctForm) {
    const tag = Object.values(presentForms.faire).includes(answerForm) ? "imparfait_present_used" : "imparfait_faire_error";
    return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, [tag, "imparfait_faire_error"], `Faire w imparfait musi pasować do osoby: ${correctForm}.`);
  }
  const allImparfaitForms = Object.values(forms[verb] || {});
  if (allImparfaitForms.includes(answerForm) && answerForm !== correctForm) {
    return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, ["imparfait_subject_ending_mismatch", "imparfait_wrong_ending"], `Końcówka imparfait musi pasować do osoby: ${correctForm}.`);
  }
  if (answerForm !== correctForm) {
    const verbTag = verb === "être" ? "imparfait_etre_irregular_error" : verb === "avoir" ? "imparfait_avoir_error" : verb === "faire" ? "imparfait_faire_error" : "imparfait_wrong_ending";
    return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, [verbTag, "imparfait_wrong_ending"], `Użyj kontrolowanej formy imparfait: ${correctForm}.`);
  }
  if (/regardait\s+film\b|regardiez\s+voiture\b|faisaient\s+exercice\b|avions\s+voiture\b/u.test(normalizedAnswer)) {
    return imparfaitErrorResult(exercise, userAnswer, normalizedAnswer, ["imparfait_wrong_structure"], "W tym zdaniu zachowaj potrzebny rodzajnik przy rzeczowniku.");
  }
  return null;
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

  const earlyPasseComposeResult = diagnosePasseCompose(exercise, userAnswer, normalizedAnswer);
  if (earlyPasseComposeResult) return earlyPasseComposeResult;

  const earlyImparfaitResult = diagnoseImparfait(exercise, userAnswer, normalizedAnswer);
  if (earlyImparfaitResult) return earlyImparfaitResult;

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

  const nounPluralResult = diagnoseNounPlurals(exercise, userAnswer, normalizedAnswer);
  if (nounPluralResult) return nounPluralResult;

  const feminineAdjectiveResult = diagnoseFeminineAdjectives(exercise, userAnswer, normalizedAnswer);
  if (feminineAdjectiveResult) return feminineAdjectiveResult;

  const adjectivePositionResult = diagnoseAdjectivePosition(exercise, userAnswer, normalizedAnswer);
  if (adjectivePositionResult) return adjectivePositionResult;

  const possessiveResult = diagnosePossessives(exercise, userAnswer, normalizedAnswer);
  if (possessiveResult) return possessiveResult;

  const demonstrativeResult = diagnoseDemonstratives(exercise, userAnswer, normalizedAnswer);
  if (demonstrativeResult) return demonstrativeResult;

  const placePrepositionResult = diagnosePlacePrepositions(exercise, userAnswer, normalizedAnswer);
  if (placePrepositionResult) return placePrepositionResult;

  const countriesCitiesPrepositionResult = diagnoseCountriesCitiesPrepositions(exercise, userAnswer, normalizedAnswer);
  if (countriesCitiesPrepositionResult) return countriesCitiesPrepositionResult;

  const allerResult = diagnoseAller(exercise, userAnswer, normalizedAnswer);
  if (allerResult) return allerResult;

  const faireResult = diagnoseFaire(exercise, userAnswer, normalizedAnswer);
  if (faireResult) return faireResult;

  const modalVerbsResult = diagnoseModalVerbs(exercise, userAnswer, normalizedAnswer);
  if (modalVerbsResult) return modalVerbsResult;

  const reflexiveVerbsResult = diagnoseReflexiveVerbs(exercise, userAnswer, normalizedAnswer);
  if (reflexiveVerbsResult) return reflexiveVerbsResult;

  const presentProgressiveResult = diagnosePresentProgressive(exercise, userAnswer, normalizedAnswer);
  if (presentProgressiveResult) return presentProgressiveResult;

  const futurProcheResult = diagnoseFuturProche(exercise, userAnswer, normalizedAnswer);
  if (futurProcheResult) return futurProcheResult;

  const passeRecentResult = diagnosePasseRecent(exercise, userAnswer, normalizedAnswer);
  if (passeRecentResult) return passeRecentResult;

  const imperatifResult = diagnoseImperatif(exercise, userAnswer, normalizedAnswer);
  if (imperatifResult) return imperatifResult;

  const passeComposeResult = diagnosePasseCompose(exercise, userAnswer, normalizedAnswer);
  if (passeComposeResult) return passeComposeResult;

  const imparfaitResult = diagnoseImparfait(exercise, userAnswer, normalizedAnswer);
  if (imparfaitResult) return imparfaitResult;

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
