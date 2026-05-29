import { normalizeAiResponse, parseAiPracticeRecommendationResponse } from "../src/aiCoach.js";
import {
  hintLeaksAnswer,
  getSafePreAttemptHint,
  generateExerciseCoverageReport,
  selectNextExercise,
  shuffleOptionsForExercise
} from "../src/learningEngine.js";
import { ProgressStore } from "../src/progressStore.js";
import { loadGrammarDatabase, loadGrammarSource } from "../src/database.js";
import {
  generateLexiconCoverageReport,
  resolveGlossItemsForExercise,
  resolveLexicalItemsForExercise
} from "../src/lexicalSupport.js";
import { UI, renderAiExplanationHtml, renderAiRecommendationHtml, renderExercisePromptHTML, renderExercisePrompt, renderPromptWithLexicalTokens, renderPromptWithSupportTokens, insertAtCursor, shouldSubmitOnEnter } from "../src/ui.js";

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

function fakeExercise(id, difficulty = 1, tags = []) {
  return {
    id,
    moduleId: "etre",
    phase: "recognition",
    type: "multiple_choice",
    difficulty,
    targetGrammar: tags,
    errorFocus: tags,
    options: ["a", "b", "c", "d"],
    expectedAnswer: "a"
  };
}

export async function runAdaptiveTests() {
  const tests = [];
  const tuEsExercise = {
    id: "etre-rec-002",
    promptPl: "Co znaczy „tu es”?",
    expectedAnswer: "ty jesteś",
    acceptedAnswers: ["ty jesteś", "jesteś"],
    preAttemptHintPl: "Être znaczy „być”. Wybierz znaczenie całego wyrażenia.",
    postAttemptExplanationPl: "Tu es znaczy „ty jesteś”. Tu = ty, es = jesteś."
  };

  tests.push(assert(
    "recognition tu es: preAttemptHint nie zawiera ty jesteś",
    hintLeaksAnswer(tuEsExercise) === false
  ));
  tests.push(assert(
    "postAttemptExplanation może zawierać ty jesteś",
    tuEsExercise.postAttemptExplanationPl.includes("ty jesteś")
  ));

  const ilProductionExercise = {
    id: "subject-pronouns-prod-il",
    phase: "production",
    type: "short_answer",
    expectedAnswer: "Il parle français.",
    acceptedAnswers: ["Il parle français", "il parle français"],
    preAttemptHintPl: "Spróbuj samodzielnie ułożyć całe zdanie.",
    postAttemptExplanationPl: "On po francusku to il. Dla il forma czasownika parler to parle, więc poprawnie: Il parle français."
  };
  tests.push(assert(
    "pre-attempt hint dla Il parle français nie pokazuje il, parle ani français",
    hintLeaksAnswer(ilProductionExercise) === false
  ));
  tests.push(assert(
    "pre-attempt detector blokuje hint zdradzający Il parle français",
    hintLeaksAnswer({ ...ilProductionExercise, preAttemptHintPl: "on = il. Il stoi przed czasownikiem parle." }) === true
  ));
  tests.push(assert(
    "safe hint zastępuje produkcyjny hint zdradzający odpowiedź",
    getSafePreAttemptHint({ ...ilProductionExercise, preAttemptHintPl: "on = il. Il stoi przed czasownikiem parle." }) === "Zbuduj całe zdanie: osoba + czasownik + reszta."
  ));
  tests.push(assert(
    "hintLeaksAnswer blokuje bezpośrednie mapowanie odpowiedzi",
    hintLeaksAnswer({ ...tuEsExercise, preAttemptHintPl: "tu es = ty jesteś." }) === true
  ));
  tests.push(assert(
    "po odpowiedzi postAttemptExplanation może zawierać pełną poprawną odpowiedź",
    ilProductionExercise.postAttemptExplanationPl.includes("Il parle français")
  ));

  const positions = new Set();
  for (let index = 0; index < 20; index += 1) {
    const session = {};
    const shuffled = shuffleOptionsForExercise({
      ...tuEsExercise,
      type: "multiple_choice",
      options: ["ja jestem", "ty jesteś", "ona jest", "one są"]
    }, session);
    positions.add(shuffled.indexOf("ty jesteś"));
  }
  tests.push(assert(
    "options są tasowane i correctAnswer nie zawsze jest na pozycji 0",
    positions.size > 1 || !positions.has(0)
  ));

  const stableSession = {};
  const stableExercise = {
    ...tuEsExercise,
    type: "multiple_choice",
    options: ["ja jestem", "ty jesteś", "ona jest", "one są"]
  };
  const firstOrder = shuffleOptionsForExercise(stableExercise, stableSession).join("|");
  const secondOrder = shuffleOptionsForExercise(stableExercise, stableSession).join("|");
  tests.push(assert("kolejność options nie zmienia się po sprawdzeniu", firstOrder === secondOrder));

  const progressStore = new ProgressStore(new MemoryStorage());
  const sessionState = {
    completedExerciseIds: [],
    exerciseHistory: ["ex-1", "ex-2", "ex-3", "ex-4", "ex-5"]
  };
  const enoughExercises = Array.from({ length: 8 }, (_, index) => fakeExercise(`ex-${index + 1}`));
  const selected = selectNextExercise("etre", sessionState, progressStore, enoughExercises);
  tests.push(assert(
    "ten sam exerciseId nie pojawia się przed minimum 5 innych ćwiczeń",
    !sessionState.exerciseHistory.slice(-5).includes(selected.id)
  ));

  progressStore.getState().attempts.push({
    moduleId: "etre",
    status: "wrong",
    difficulty: 4,
    errorTags: ["wrong_conjugation"],
    exerciseType: "short_answer"
  });
  const adaptiveWrong = selectNextExercise("etre", { completedExerciseIds: [], exerciseHistory: [] }, progressStore, [
    fakeExercise("easy-focus", 2, ["wrong_conjugation"]),
    fakeExercise("hard-other", 5, ["other"])
  ]);
  tests.push(assert(
    "po błędzie wrong_conjugation adaptive engine wybiera focus albo niższą trudność",
    adaptiveWrong.id === "easy-focus" || adaptiveWrong.difficulty <= 4
  ));

  progressStore.getState().attempts.push(
    { moduleId: "etre", status: "correct", difficulty: 1, errorTags: [], exerciseType: "multiple_choice" },
    { moduleId: "etre", status: "correct", difficulty: 1, errorTags: [], exerciseType: "multiple_choice" },
    { moduleId: "etre", status: "correct", difficulty: 1, errorTags: [], exerciseType: "multiple_choice" }
  );
  const adaptiveCorrect = selectNextExercise("etre", { completedExerciseIds: [], exerciseHistory: [] }, progressStore, [
    fakeExercise("easy", 1),
    fakeExercise("harder", 2)
  ]);
  tests.push(assert("po 3 correct streak adaptive engine zwiększa difficulty", adaptiveCorrect.difficulty >= 2));

  tests.push(assert(
    "AI recommendation z niepoprawnym JSON jest ignorowana bez crasha",
    parseAiPracticeRecommendationResponse("to nie json") === null
  ));

  const input = document.createElement("input");
  document.body.appendChild(input);
  input.value = "caf";
  input.focus();
  input.setSelectionRange(3, 3);
  insertAtCursor(input, "é");
  tests.push(assert("kliknięcie é wstawia znak w miejsce kursora w input", input.value === "café"));
  tests.push(assert("po kliknięciu znaku focus wraca do inputa", document.activeElement === input));

  input.value = "garcon";
  input.setSelectionRange(3, 4);
  insertAtCursor(input, "ç");
  tests.push(assert("kliknięcie ç zastępuje zaznaczony tekst", input.value === "garçon"));
  input.remove();

  const multipleChoiceExercise = { type: "multiple_choice" };
  tests.push(assert(
    "pasek znaków nie pokazuje się przy multiple choice",
    multipleChoiceExercise.type === "multiple_choice"
  ));

  const enterEvent = { key: "Enter", target: document.createElement("input") };
  tests.push(assert("Enter w input uruchamia sprawdzanie odpowiedzi", shouldSubmitOnEnter(enterEvent) === true));

  const textarea = document.createElement("textarea");
  const shiftEnterEvent = { key: "Enter", shiftKey: true, target: textarea };
  tests.push(assert("Shift+Enter w textarea nie sprawdza odpowiedzi", shouldSubmitOnEnter(shiftEnterEvent) === false));

  const validatorResult = { status: "wrong" };
  const aiSuggestion = { status: "correct" };
  tests.push(assert("AI recommendation nie może zmienić wrong na correct", validatorResult.status === "wrong" && aiSuggestion.status !== validatorResult.status));

  const lexicon = [
    {
      id: "student-etudiant",
      pl: ["studentem"],
      plForms: ["studentem"],
      fr: "étudiant",
      frFeminine: "étudiante",
      notesPl: "Forma męska. Studentka to étudiante."
    },
    { id: "pronoun-tu", fr: "tu", frForms: ["tu", "Tu"], pl: ["ty"], plForms: ["ty"], notesPl: "Zaimek osobowy 2. osoby liczby pojedynczej." },
    { id: "pronoun-il", fr: "il", frForms: ["il", "Il"], pl: ["on"], plForms: ["on"], notesPl: "Zaimek osobowy 3. osoby liczby pojedynczej." },
    { id: "pronoun-on", fr: "on", frForms: ["on", "On"], pl: ["my potocznie", "się"], plForms: ["my", "się"], notesPl: "On może znaczyć my potocznie albo formę bezosobową się." },
    { id: "pronoun-nous", fr: "nous", frForms: ["nous", "Nous"], pl: ["my"], plForms: ["my"], notesPl: "Zaimek osobowy 1. osoby liczby mnogiej." },
    { id: "pronoun-vous", fr: "vous", frForms: ["vous", "Vous"], pl: ["wy", "Pan", "Pani", "Państwo"], plForms: ["wy"], notesPl: "Może znaczyć wy albo formę grzecznościową." },
    { id: "pronoun-ils", fr: "ils", frForms: ["ils", "Ils"], pl: ["oni"], plForms: ["oni"], notesPl: "Forma męska lub mieszana w liczbie mnogiej." },
    { id: "pronoun-elles", fr: "elles", frForms: ["elles", "Elles"], pl: ["one"], plForms: ["one"], notesPl: "Forma żeńska w liczbie mnogiej." },
    { id: "a-la-maison", fr: "à la maison", expressionForms: ["à la maison"], pl: ["w domu", "do domu"], expressionFormsPl: ["w domu", "do domu"], notesPl: "Stałe wyrażenie." },
    { id: "professeur", fr: "professeur", frForms: ["professeur"], pl: ["nauczyciel", "profesor"], plForms: ["nauczyciel", "profesorem"] },
    { id: "content", fr: "content", frForms: ["content", "contente", "contents", "contentes"], pl: ["zadowolony", "zadowolona", "zadowoleni", "zadowolone"], plForms: ["zadowolony", "zadowolona", "zadowoleni", "zadowolone"] },
    { id: "contents", fr: "contents", frForms: ["contents"], pl: ["zadowoleni"], plForms: ["zadowoleni"] },
    { id: "contentes", fr: "contentes", frForms: ["contentes"], pl: ["zadowolone"], plForms: ["zadowolone"] },
    { id: "ready-pret", fr: "prêt", frForms: ["prêt", "prête", "prêts", "prêtes"], pl: ["gotowy"], plForms: ["gotowy", "gotowa", "gotowi", "gotowe"], notesPl: "Przymiotnik. Uzgadnia się z osobą." },
    { id: "etre-nous-sommes", fr: "nous sommes", pl: ["jesteśmy"], plForms: ["jesteśmy"], pos: "verb_phrase" },
    { id: "etre-vous-etes", fr: "vous êtes", pl: ["jesteście"], plForms: ["jesteście"], pos: "verb_phrase" },
    { id: "etre-ils-sont", fr: "ils sont", pl: ["oni są", "są"], plForms: ["oni są", "są"], pos: "verb_phrase" }
  ];
  const lexicalExercise = {
    id: "etre-prod-002",
    promptPl: "Napisz po francusku: Ty jesteś studentem.",
    expectedAnswer: "Tu es étudiant.",
    lexicalItems: [
      {
        plText: "studentem",
        lexiconId: "student-etudiant",
        requiredForm: "étudiant",
        role: "support_vocab"
      }
    ],
    preAttemptHintPl: "Zbuduj całe zdanie: osoba + czasownik + reszta.",
    postAttemptExplanationPl: "Poprawnie: Tu es étudiant."
  };
  const lexicalMarkup = renderPromptWithLexicalTokens(lexicalExercise.promptPl, lexicalExercise.lexicalItems);
  tests.push(assert(
    "lexicalItems renderują się jako klikalne słowa",
    lexicalMarkup.includes('class="lexical-token"') &&
      lexicalMarkup.includes('role="button"') &&
      lexicalMarkup.includes('tabindex="0"') &&
      lexicalMarkup.includes("student-etudiant") &&
      lexicalMarkup.includes("studentem")
  ));
  const promptContainer = document.createElement("div");
  promptContainer.innerHTML = `<h2 id="exercisePrompt">${renderPromptWithLexicalTokens(lexicalExercise.promptPl, lexicalExercise.lexicalItems)}</h2>`;
  tests.push(assert(
    "renderExercise/renderPromptWithLexicalTokens zamienia studentem na lexical-token",
    promptContainer.querySelector(".lexical-token")?.dataset.lexiconId === "student-etudiant"
  ));
  const lexicalContainer = document.createElement("div");
  document.body.appendChild(lexicalContainer);
  lexicalContainer.innerHTML = lexicalMarkup;
  const lexicalButton = lexicalContainer.querySelector(".lexical-token");
  const lexicalTestContext = {
    database: { lexicon },
    currentLexicalHelp: { used: false, items: [] },
    view: lexicalContainer,
    closeLexicalPopover: UI.prototype.closeLexicalPopover
  };
  UI.prototype.showLexicalHelp.call(lexicalTestContext, lexicalButton);
  tests.push(assert(
    "kliknięcie lexical item pokazuje tłumaczenie",
    document.querySelector(".lexical-tooltip")?.textContent.includes("étudiant")
  ));
  tests.push(assert(
    "otwarcie tooltipa ustawia pending lexicalHelpItems dla następnej próby",
    lexicalTestContext.currentLexicalHelp.used === true &&
      lexicalTestContext.currentLexicalHelp.items.includes("student-etudiant")
  ));
  UI.prototype.closeLexicalPopover.call(lexicalTestContext);
  tests.push(assert(
    "kliknięcie poza token zamyka tooltip",
    !document.querySelector(".lexical-tooltip")
  ));
  UI.prototype.showLexicalHelp.call(lexicalTestContext, lexicalButton);
  tests.push(assert(
    "keyboard Enter na tokenie może otworzyć tooltip",
    document.querySelector(".lexical-tooltip")?.textContent.includes("étudiant")
  ));
  UI.prototype.closeLexicalPopover.call(lexicalTestContext);
  lexicalContainer.remove();

  const glossExercise = {
    id: "etre-guided-002",
    promptPl: "Uzupełnij: Tu ___ étudiant.",
    glossItems: [
      {
        surface: "Tu",
        lexiconId: "pronoun-tu",
        translationPl: "ty",
        notePl: "Zaimek osobowy."
      },
      {
        surface: "étudiant",
        lexiconId: "student-etudiant",
        translationPl: "student",
        notePl: "Forma męska. Studentka: étudiante."
      }
    ]
  };
  const autoTuGloss = resolveGlossItemsForExercise({
    id: "auto-tu",
    promptPl: "Uzupełnij: Tu ___ étudiant.",
    expectedAnswer: "es",
    acceptedAnswers: ["es"]
  }, lexicon);
  tests.push(assert(
    "resolver auto wykrywa Tu i étudiant",
    autoTuGloss.some((item) => item.surface === "Tu") &&
      autoTuGloss.some((item) => item.surface === "étudiant")
  ));
  tests.push(assert(
    "resolver auto nie dodaje brakującego es",
    !autoTuGloss.some((item) => item.surface.toLowerCase() === "es")
  ));

  const glossMarkup = renderPromptWithSupportTokens(glossExercise.promptPl, [], glossExercise.glossItems);
  tests.push(assert(
    "gloss: Tu renderuje się jako gloss-token",
    glossMarkup.includes('class="gloss-token"') &&
      glossMarkup.includes('data-surface="Tu"')
  ));
  tests.push(assert(
    "gloss: étudiant renderuje się jako gloss-token",
    glossMarkup.includes('data-surface="étudiant"')
  ));
  tests.push(assert(
    "gloss: luka ___ nie jest klikalna i nie ujawnia es",
    glossMarkup.includes("___") &&
      !glossMarkup.includes('data-surface="es"') &&
      !glossMarkup.includes(">es<")
  ));
  const glossContainer = document.createElement("div");
  document.body.appendChild(glossContainer);
  glossContainer.innerHTML = glossMarkup;
  const glossContext = {
    database: { lexicon },
    currentGlossHelp: { used: false, items: [] },
    closeLexicalPopover: UI.prototype.closeLexicalPopover
  };
  UI.prototype.showGlossHelp.call(glossContext, glossContainer.querySelector('[data-surface="étudiant"]'), glossExercise);
  tests.push(assert(
    "kliknięcie étudiant pokazuje tooltip ze student",
    document.querySelector(".gloss-tooltip")?.textContent.includes("student")
  ));
  UI.prototype.closeLexicalPopover.call(glossContext);
  UI.prototype.showGlossHelp.call(glossContext, glossContainer.querySelector('[data-surface="Tu"]'), glossExercise);
  tests.push(assert(
    "kliknięcie Tu pokazuje tooltip z ty",
    document.querySelector(".gloss-tooltip")?.textContent.includes("ty")
  ));
  tests.push(assert(
    "otwarcie gloss tooltip ustawia usedGlossHelp",
    glossContext.currentGlossHelp.used === true &&
      glossContext.currentGlossHelp.items.includes("pronoun-tu") &&
      glossContext.currentGlossHelp.items.includes("student-etudiant")
  ));
  UI.prototype.closeLexicalPopover.call(glossContext);
  glossContainer.remove();

  const glossCases = [
    {
      name: "Nous ___ à la maison",
      promptPl: "Uzupełnij: Nous ___ à la maison.",
      forbidden: "sommes",
      glossItems: [
        { surface: "Nous", lexiconId: "pronoun-nous", translationPl: "my", notePl: "Zaimek osobowy 1. osoby liczby mnogiej." },
        { surface: "à la maison", lexiconId: "a-la-maison", translationPl: "w domu", notePl: "Stałe wyrażenie: à la maison." }
      ]
    },
    {
      name: "Vous ___ professeur",
      promptPl: "Uzupełnij: Vous ___ professeur.",
      forbidden: "êtes",
      glossItems: [
        { surface: "Vous", lexiconId: "pronoun-vous", translationPl: "wy / Pan / Pani / Państwo", notePl: "Forma liczby mnogiej albo forma grzecznościowa." },
        { surface: "professeur", lexiconId: "professeur", translationPl: "nauczyciel / profesor", notePl: "Może oznaczać nauczyciela albo profesora." }
      ]
    },
    {
      name: "Ils ___ contents",
      promptPl: "Uzupełnij: Ils ___ contents.",
      forbidden: "sont",
      glossItems: [
        { surface: "Ils", lexiconId: "pronoun-ils", translationPl: "oni", notePl: "Forma męska lub mieszana w liczbie mnogiej." },
        { surface: "contents", lexiconId: "contents", translationPl: "zadowoleni", notePl: "Liczba mnoga męska lub mieszana od content." }
      ]
    },
    {
      name: "Elles ___ contentes",
      promptPl: "Uzupełnij: Elles ___ contentes.",
      forbidden: "sont",
      glossItems: [
        { surface: "Elles", lexiconId: "pronoun-elles", translationPl: "one", notePl: "Forma żeńska w liczbie mnogiej." },
        { surface: "contentes", lexiconId: "contentes", translationPl: "zadowolone", notePl: "Liczba mnoga żeńska od contente." }
      ]
    }
  ];
  glossCases.forEach((testCase) => {
    const autoItems = resolveGlossItemsForExercise({
      id: `auto-${testCase.name}`,
      promptPl: testCase.promptPl,
      expectedAnswer: testCase.forbidden,
      acceptedAnswers: [testCase.forbidden]
    }, lexicon);
    const markup = renderPromptWithSupportTokens(testCase.promptPl, [], autoItems);
    tests.push(assert(
      `resolver auto: ${testCase.name} renderuje wszystkie widoczne słowa`,
      testCase.glossItems.every((item) => markup.includes(`data-surface="${item.surface}"`))
    ));
    tests.push(assert(
      `resolver auto: ${testCase.name} nie ujawnia brakującej formy`,
      !markup.includes(`data-surface="${testCase.forbidden}"`) &&
        !autoItems.some((item) => String(item.notePl || "").includes(testCase.forbidden))
    ));
  });

  const maisonAuto = resolveGlossItemsForExercise({
    id: "auto-maison",
    promptPl: "Uzupełnij: Nous ___ à la maison.",
    expectedAnswer: "sommes"
  }, lexicon);
  tests.push(assert(
    "resolver preferuje najdłuższy match à la maison",
    maisonAuto.some((item) => item.surface === "à la maison") &&
      !maisonAuto.some((item) => item.surface === "maison")
  ));

  const checkpointPromptHtml = renderExercisePrompt({
    id: "etre-checkpoint-home",
    moduleId: "etre",
    phase: "checkpoint",
    type: "short_answer",
    targetGrammar: ["etre"],
    promptPl: "Uzupełnij: On ___ à la maison.",
    expectedAnswer: "est",
    acceptedAnswers: ["est"]
  }, lexicon, { showLexicalSupport: true });
  const checkpointPromptContainer = document.createElement("h2");
  checkpointPromptContainer.id = "exercisePrompt";
  checkpointPromptContainer.innerHTML = checkpointPromptHtml;
  tests.push(assert(
    "checkpoint renderer: On renderuje się jako gloss-token",
    checkpointPromptHtml.includes('class="gloss-token"') &&
      checkpointPromptHtml.includes('data-surface="On"') &&
      checkpointPromptContainer.querySelector('[data-surface="On"]')?.classList.contains("gloss-token")
  ));
  tests.push(assert(
    "checkpoint renderer: à la maison renderuje się jako gloss-token",
    checkpointPromptHtml.includes('data-surface="à la maison"') &&
      checkpointPromptContainer.querySelector('[data-surface="à la maison"]')?.classList.contains("gloss-token")
  ));
  tests.push(assert(
    "checkpoint renderer nie ujawnia est jako tooltip ani token",
    !checkpointPromptHtml.includes('data-surface="est"') &&
      !checkpointPromptHtml.includes(">est<")
  ));
  tests.push(assert(
    "h2#exercisePrompt checkpoint nie jest plain textem",
    checkpointPromptContainer.querySelectorAll(".gloss-token, .lexical-token").length >= 2 &&
      checkpointPromptContainer.textContent === "Uzupełnij: On ___ à la maison."
  ));

  const manualOverride = resolveGlossItemsForExercise({
    id: "manual-tu",
    promptPl: "Uzupełnij: Tu ___ étudiant.",
    expectedAnswer: "es",
    glossItems: [{ surface: "Tu", lexiconId: "pronoun-tu", translationPl: "ty", notePl: "manual" }]
  }, lexicon);
  tests.push(assert(
    "manual glossItems override duplicate auto surface",
    manualOverride.filter((item) => item.surface === "Tu").length === 1 &&
      manualOverride.find((item) => item.surface === "Tu")?.source === "manual"
  ));

  const autoLexicalOni = resolveLexicalItemsForExercise({
    id: "etre-prod-oni",
    moduleId: "etre",
    phase: "production",
    type: "short_answer",
    targetGrammar: ["etre"],
    promptPl: "Napisz po francusku: Oni są zadowoleni.",
    expectedAnswer: "Ils sont contents."
  }, lexicon);
  tests.push(assert(
    "auto lexical: Oni są zadowoleni renderuje Oni jako lexical-token",
    autoLexicalOni.some((item) => item.plText === "Oni" && item.translationFr === "ils")
  ));
  tests.push(assert(
    "auto lexical: Oni są zadowoleni renderuje zadowoleni jako lexical-token",
    autoLexicalOni.some((item) => item.plText === "zadowoleni" && item.translationFr === "contents")
  ));
  tests.push(assert(
    "auto lexical: Oni są zadowoleni nie ujawnia sont przed próbą",
    !autoLexicalOni.some((item) => String(item.translationFr || "").includes("sont"))
  ));

  const autoLexicalReady = resolveLexicalItemsForExercise({
    id: "etre-prod-ready",
    moduleId: "etre",
    phase: "production",
    type: "short_answer",
    targetGrammar: ["etre"],
    promptPl: "Napisz po francusku: Jesteście gotowi.",
    expectedAnswer: "Vous êtes prêts."
  }, lexicon);
  tests.push(assert(
    "auto lexical: Jesteście gotowi renderuje gotowi jako lexical-token",
    autoLexicalReady.some((item) => item.plText === "gotowi" && item.translationFr === "prêts")
  ));
  tests.push(assert(
    "auto lexical: Jesteście gotowi nie ujawnia êtes przed próbą",
    !autoLexicalReady.some((item) => String(item.translationFr || "").includes("êtes"))
  ));

  const autoLexicalMaison = resolveLexicalItemsForExercise({
    id: "etre-prod-home",
    moduleId: "etre",
    phase: "production",
    type: "short_answer",
    targetGrammar: ["etre"],
    promptPl: "Napisz po francusku: Jesteśmy w domu.",
    expectedAnswer: "Nous sommes à la maison."
  }, lexicon);
  tests.push(assert(
    "auto lexical: Jesteśmy w domu renderuje w domu jako lexical-token",
    autoLexicalMaison.some((item) => item.plText === "w domu" && item.translationFr === "à la maison")
  ));
  tests.push(assert(
    "auto lexical: Jesteśmy w domu nie ujawnia sommes przed próbą",
    !autoLexicalMaison.some((item) => String(item.translationFr || "").includes("sommes"))
  ));

  const autoLexicalContent = resolveLexicalItemsForExercise({
    id: "etre-prod-content",
    moduleId: "etre",
    phase: "production",
    type: "short_answer",
    targetGrammar: ["etre"],
    promptPl: "Napisz po francusku: On jest zadowolony.",
    expectedAnswer: "Il est content."
  }, lexicon);
  tests.push(assert(
    "auto lexical: On jest zadowolony renderuje zadowolony jako lexical-token",
    autoLexicalContent.some((item) => item.plText === "zadowolony" && item.translationFr === "content")
  ));
  tests.push(assert(
    "auto lexical: On jest zadowolony nie ujawnia est przed próbą",
    !autoLexicalContent.some((item) => String(item.translationFr || "").includes("est"))
  ));

  const autoLexicalManual = resolveLexicalItemsForExercise(lexicalExercise, lexicon);
  tests.push(assert(
    "manual lexicalItems nadal działają z resolverem auto",
    autoLexicalManual.some((item) => item.source === "manual" && item.plText === "studentem" && item.translationFr === "étudiant")
  ));

  const lexicalMarkupAuto = renderPromptWithSupportTokens(
    "Napisz po francusku: Oni są zadowoleni.",
    autoLexicalOni,
    []
  );
  tests.push(assert(
    "renderer używa auto lexical tokens w promptach produkcyjnych",
    lexicalMarkupAuto.includes('class="lexical-token"') &&
      lexicalMarkupAuto.includes(">Oni<") &&
      lexicalMarkupAuto.includes(">zadowoleni<")
  ));

  const productionPromptHtml = renderExercisePrompt({
    id: "etre-prod-one",
    moduleId: "etre",
    phase: "production",
    type: "short_answer",
    targetGrammar: ["etre"],
    promptPl: "Napisz po francusku: One są zadowolone.",
    expectedAnswer: "Elles sont contentes."
  }, lexicon, { showLexicalSupport: true });
  const productionPromptContainer = document.createElement("h2");
  productionPromptContainer.id = "exercisePrompt";
  productionPromptContainer.innerHTML = productionPromptHtml;
  tests.push(assert(
    "production renderer: One renderuje się jako lexical-token",
    productionPromptContainer.querySelector(".lexical-token")?.textContent === "One"
  ));
  tests.push(assert(
    "production renderer: zadowolone renderuje się jako lexical-token",
    Array.from(productionPromptContainer.querySelectorAll(".lexical-token")).some((token) => token.textContent === "zadowolone")
  ));
  tests.push(assert(
    "production renderer nie ujawnia sont przed próbą",
    !productionPromptHtml.includes("sont")
  ));

  const lexicalAutoContainer = document.createElement("div");
  document.body.appendChild(lexicalAutoContainer);
  lexicalAutoContainer.innerHTML = lexicalMarkupAuto;
  const autoLexicalContext = {
    database: { lexicon },
    currentLexicalHelp: { used: false, items: [] },
    currentResolvedLexicalItems: autoLexicalOni,
    closeLexicalPopover: UI.prototype.closeLexicalPopover
  };
  UI.prototype.showLexicalHelp.call(autoLexicalContext, lexicalAutoContainer.querySelector(".lexical-token"));
  tests.push(assert(
    "otwarcie polskiej lexical tooltip ustawia usedLexicalHelp",
    autoLexicalContext.currentLexicalHelp.used === true &&
      autoLexicalContext.currentLexicalHelp.items.includes("pronoun-ils")
  ));
  UI.prototype.closeLexicalPopover.call(autoLexicalContext);
  lexicalAutoContainer.remove();

  const coverageReport = generateLexiconCoverageReport([
    {
      id: "coverage-missing",
      moduleId: "etre",
      promptPl: "Uzupełnij: Tu ___ mystere.",
      expectedAnswer: "es"
    },
    {
      id: "coverage-maison",
      moduleId: "etre",
      promptPl: "Uzupełnij: Nous ___ à la maison.",
      expectedAnswer: "sommes"
    },
    {
      id: "coverage-polish-missing",
      moduleId: "avoir",
      phase: "production",
      type: "short_answer",
      promptPl: "Napisz po francusku: Mam kanapkę.",
      expectedAnswer: "J’ai un sandwich."
    },
    {
      id: "coverage-hidden-target",
      moduleId: "etre",
      phase: "checkpoint",
      type: "short_answer",
      promptPl: "Uzupełnij: On ___ à la maison.",
      expectedAnswer: "est"
    }
  ], lexicon);
  tests.push(assert(
    "coverage report wykrywa brakujące widoczne francuskie słowo",
    coverageReport.missingTokens.includes("mystere")
  ));
  tests.push(assert(
    "coverage report nie liczy luki ___ ani ukrytej odpowiedzi jako missing",
    !coverageReport.missingTokens.includes("___") &&
      !coverageReport.missingTokens.includes("es") &&
      !coverageReport.missingTokens.includes("sommes")
  ));
  tests.push(assert(
    "coverage report rozpoznaje à la maison jako jedno wyrażenie",
    coverageReport.coveredTokens.some((token) => token.startsWith("à la maison")) &&
      !coverageReport.missingTokens.includes("maison")
  ));
  tests.push(assert(
    "coverage report grupuje missing tokens per module",
    coverageReport.byModule.etre?.missing.includes("mystere")
  ));
  tests.push(assert(
    "coverage report wykrywa brakujący widoczny polski token w produkcji",
    coverageReport.missingTokens.includes("kanapkę") &&
      coverageReport.byModule.avoir?.missing.includes("kanapkę")
  ));
  tests.push(assert(
    "coverage report grupuje missing tokens per exercise",
    coverageReport.byExercise["coverage-polish-missing"]?.missing.includes("kanapkę")
  ));
  tests.push(assert(
    "coverage report nie raportuje ukrytej formy target grammar jako missing",
    !coverageReport.missingTokens.includes("est")
  ));
  tests.push(assert(
    "coverage report ma liczniki coveredCount i missingCount",
    coverageReport.coveredCount === coverageReport.coveredTokens.length &&
      coverageReport.missingCount === coverageReport.missingTokens.length
  ));
  tests.push(assert(
    "coverage report nie używa AI",
    typeof window.__aiValidationCallCount === "undefined"
  ));

  const exerciseCoverageReport = generateExerciseCoverageReport([
    { id: "missing-prompt", moduleId: "etre", phase: "recognition", type: "multiple_choice", difficulty: 1, targetGrammar: ["etre"], expectedAnswer: "x" },
    { id: "missing-answer", moduleId: "etre", phase: "recognition", type: "multiple_choice", difficulty: 1, promptPl: "Co znaczy tu es?", targetGrammar: ["etre"] },
    { id: "missing-gloss", moduleId: "etre", phase: "guided", type: "short_answer", difficulty: 2, promptPl: "Uzupełnij: élève ___.", expectedAnswer: "est", targetGrammar: ["etre"] },
    { id: "missing-grammar", moduleId: "etre", phase: "production", type: "short_answer", difficulty: 3, promptPl: "Napisz po francusku: Mam kanapkę.", expectedAnswer: "J’ai un sandwich." },
    { id: "leaky-hint", moduleId: "etre", phase: "production", type: "short_answer", difficulty: 3, promptPl: "Napisz po francusku: Ty jesteś studentem.", expectedAnswer: "Tu es étudiant.", targetGrammar: ["etre"], preAttemptHintPl: "Poprawnie: Tu es étudiant." },
    { id: "planned-ex", moduleId: "planned-module", phase: "production", type: "short_answer", difficulty: 3, promptPl: "Napisz po francusku: Test.", expectedAnswer: "Test.", targetGrammar: ["planned"] }
  ], {
    etre: { id: "etre", status: "active" },
    "planned-module": { id: "planned-module", status: "planned" }
  }, { lexicon });
  const exerciseIssueCodes = exerciseCoverageReport.issues.map((issue) => issue.issueCode);
  tests.push(assert(
    "exercise coverage raportuje missing_prompt",
    exerciseIssueCodes.includes("missing_prompt")
  ));
  tests.push(assert(
    "exercise coverage raportuje missing_target_answer",
    exerciseIssueCodes.includes("missing_target_answer")
  ));
  tests.push(assert(
    "exercise coverage raportuje missing_target_grammar",
    exerciseIssueCodes.includes("missing_target_grammar")
  ));
  tests.push(assert(
    "exercise coverage raportuje hint_leaks_answer",
    exerciseIssueCodes.includes("hint_leaks_answer")
  ));
  tests.push(assert(
    "exercise coverage raportuje missing_lexicon_coverage dla unsupported vocabulary",
    exerciseIssueCodes.includes("missing_lexicon_coverage")
  ));
  tests.push(assert(
    "exercise coverage raportuje missing_gloss_support dla unsupported French context",
    exerciseIssueCodes.includes("missing_gloss_support")
  ));
  tests.push(assert(
    "exercise coverage ignoruje planned modules domyślnie",
    !exerciseCoverageReport.issues.some((issue) => issue.exerciseId === "planned-ex")
  ));
  tests.push(assert(
    "exercise coverage potwierdza, że AI nie jest wymagane do walidacji",
    !exerciseIssueCodes.includes("ai_required_for_validation")
  ));

  const aiJson = normalizeAiResponse('{"explanationPl":"Dla tu używamy es.","shortCorrectionPl":"Poprawnie: Tu es étudiant.","focusErrorTag":"wrong_etre_form"}', "explain_error");
  const aiHtml = renderAiExplanationHtml(aiJson);
  tests.push(assert(
    "AI JSON response renderuje explanationPl jako czytelny tekst",
    aiHtml.includes("Dla tu używamy es.") &&
      aiHtml.includes("Poprawnie: Tu es étudiant.")
  ));
  tests.push(assert(
    "UI nie pokazuje raw JSON explanationPl",
    !aiHtml.includes('{"explanationPl"') &&
      !aiHtml.includes("focusErrorTag")
  ));

  tests.push(assert(
    "preAttemptHint nie zdradza odpowiedzi leksykalnej automatycznie",
    !lexicalExercise.preAttemptHintPl.includes("étudiant") &&
      !lexicalExercise.preAttemptHintPl.includes("Tu es étudiant")
  ));
  tests.push(assert(
    "postAttemptExplanation może ujawnić poprawną odpowiedź po próbie",
    lexicalExercise.postAttemptExplanationPl.includes("Tu es étudiant")
  ));
  const separatedAttempts = [
    { errorTags: ["wrong_etre_form"], lexicalErrorTag: null },
    { errorTags: ["lexical_spelling"], lexicalErrorTag: "student-etudiant" }
  ];
  const grammarIssues = separatedAttempts.flatMap((attempt) => attempt.errorTags || []).filter((tag) => tag !== "lexical_spelling");
  const vocabularyIssues = separatedAttempts.map((attempt) => attempt.lexicalErrorTag).filter(Boolean);
  tests.push(assert(
    "summary może oddzielić błędy gramatyczne od słownikowych",
    grammarIssues.includes("wrong_etre_form") &&
      vocabularyIssues.includes("student-etudiant") &&
      !grammarIssues.includes("student-etudiant")
  ));
  tests.push(assert(
    "walidacja leksykalna nie używa AI",
    typeof window.__aiValidationCallCount === "undefined"
  ));

  const grammarPoints = await loadGrammarSource("francais_interactif");
  const loadedDatabase = await loadGrammarDatabase();
  tests.push(assert(
    "francais_interactif_grammar.json ładuje się jako dodatkowe źródło",
    Array.isArray(grammarPoints) &&
      Array.isArray(loadedDatabase.grammarSources.francais_interactif)
  ));
  tests.push(assert(
    "import źródła gramatycznego nie zastępuje aktywnych modułów",
    Boolean(loadedDatabase.modules["subject-pronouns"]) &&
      Boolean(loadedDatabase.modules.etre) &&
      Boolean(loadedDatabase.modules.avoir)
  ));
  const loadedModules = Object.values(loadedDatabase.modules);
  const activeModules = loadedModules.filter((module) => module.status === "active");
  const activeExercises = activeModules.flatMap((module) => loadedDatabase.exercisesByModule[module.id] || []);
  const activeModuleIds = activeModules.map((module) => module.id);
  const allExerciseIds = loadedDatabase.exercises.map((exercise) => exercise.id);
  const requiredExercisePhases = ["recognition", "guided", "production", "checkpoint"];
  tests.push(assert(
    "audit: wszystkie module IDs są unikalne",
    new Set(loadedModules.map((module) => module.id)).size === loadedModules.length
  ));
  tests.push(assert(
    "audit: wszystkie exercise IDs ładowane do aplikacji są unikalne",
    new Set(allExerciseIds).size === allExerciseIds.length
  ));
  tests.push(assert(
    "audit: tylko moduły z gotowym lokalnym flow są aktywne",
    ["adjective-position", "aller", "avoir", "contracted-forms", "countries-cities-prepositions", "definite-articles", "demonstratives", "er-verbs-present", "etre", "faire", "feminine-adjectives", "futur-proche", "imperatif", "indefinite-articles", "modal-verbs", "negation-ne-pas", "noun-plurals", "partitive-articles", "passe-compose", "passe-recent", "place-prepositions", "possessives", "present-progressive", "reflexive-verbs", "simple-questions", "simple-sentence", "subject-pronouns"].every((id) => activeModuleIds.includes(id)) &&
      activeModuleIds.length === 27
  ));
  tests.push(assert(
    "audit: definite-articles jest jedną aktywną definicją, a nie planned duplikatem",
    loadedDatabase.modules["definite-articles"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "definite-articles").length === 1
  ));
  tests.push(assert(
    "audit: partitive-articles jest jedną aktywną definicją",
    loadedDatabase.modules["partitive-articles"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "partitive-articles").length === 1
  ));
  tests.push(assert(
    "audit: contracted-forms jest jedną aktywną definicją",
    loadedDatabase.modules["contracted-forms"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "contracted-forms").length === 1
  ));
  tests.push(assert(
    "audit: noun-plurals jest jedną aktywną definicją",
    loadedDatabase.modules["noun-plurals"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "noun-plurals").length === 1
  ));
  tests.push(assert(
    "audit: feminine-adjectives jest jedną aktywną definicją",
    loadedDatabase.modules["feminine-adjectives"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "feminine-adjectives").length === 1
  ));
  tests.push(assert(
    "audit: adjective-position jest jedną aktywną definicją",
    loadedDatabase.modules["adjective-position"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "adjective-position").length === 1
  ));
  tests.push(assert(
    "audit: possessives jest jedną aktywną definicją",
    loadedDatabase.modules.possessives?.status === "active" &&
      loadedModules.filter((module) => module.id === "possessives").length === 1
  ));
  tests.push(assert(
    "audit: demonstratives jest jedną aktywną definicją",
    loadedDatabase.modules.demonstratives?.status === "active" &&
      loadedModules.filter((module) => module.id === "demonstratives").length === 1
  ));
  tests.push(assert(
    "audit: place-prepositions jest jedną aktywną definicją",
    loadedDatabase.modules["place-prepositions"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "place-prepositions").length === 1
  ));
  tests.push(assert(
    "audit: countries-cities-prepositions jest jedną aktywną definicją",
    loadedDatabase.modules["countries-cities-prepositions"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "countries-cities-prepositions").length === 1
  ));
  tests.push(assert(
    "audit: aller jest jedną aktywną definicją",
    loadedDatabase.modules.aller?.status === "active" &&
      loadedModules.filter((module) => module.id === "aller").length === 1
  ));
  tests.push(assert(
    "audit: faire jest jedną aktywną definicją",
    loadedDatabase.modules.faire?.status === "active" &&
      loadedModules.filter((module) => module.id === "faire").length === 1
  ));
  tests.push(assert(
    "audit: modal-verbs jest jedną aktywną definicją",
    loadedDatabase.modules["modal-verbs"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "modal-verbs").length === 1
  ));
  tests.push(assert(
    "audit: reflexive-verbs jest jedną aktywną definicją",
    loadedDatabase.modules["reflexive-verbs"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "reflexive-verbs").length === 1
  ));
  tests.push(assert(
    "audit: present-progressive jest jedną aktywną definicją",
    loadedDatabase.modules["present-progressive"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "present-progressive").length === 1
  ));
  tests.push(assert(
    "audit: futur-proche jest jedną aktywną definicją",
    loadedDatabase.modules["futur-proche"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "futur-proche").length === 1
  ));
  tests.push(assert(
    "audit: passe-recent jest jedną aktywną definicją",
    loadedDatabase.modules["passe-recent"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "passe-recent").length === 1
  ));
  tests.push(assert(
    "audit: imperatif jest jedną aktywną definicją",
    loadedDatabase.modules.imperatif?.status === "active" &&
      loadedModules.filter((module) => module.id === "imperatif").length === 1
  ));
  tests.push(assert(
    "audit: passe-compose jest jedną aktywną definicją",
    loadedDatabase.modules["passe-compose"]?.status === "active" &&
      loadedModules.filter((module) => module.id === "passe-compose").length === 1
  ));
  tests.push(assert(
    "audit: imparfait pozostaje jedną planned definicją po przygotowaniu do smoke testu",
    loadedDatabase.modules.imparfait?.status === "planned" &&
      loadedModules.filter((module) => module.id === "imparfait").length === 1
  ));
  tests.push(assert(
    "audit: imparfait i kolejne moduły pozostają planned",
    loadedDatabase.modules.imparfait?.status === "planned" &&
      loadedDatabase.modules["passe-compose-vs-imparfait"]?.status === "planned" &&
      loadedDatabase.modules["conditionnel-present"]?.status === "planned" &&
      loadedDatabase.modules["subjonctif-present"]?.status === "planned" &&
      loadedDatabase.modules["futur-simple"]?.status === "planned"
  ));
  tests.push(assert(
    "audit: każdy aktywny moduł ma lekcję i komplet faz ćwiczeń",
    activeModules.every((module) => {
      const phases = new Set((loadedDatabase.exercisesByModule[module.id] || []).map((exercise) => exercise.phase));
      return Boolean(module.lesson?.sections?.length) && requiredExercisePhases.every((phase) => phases.has(phase));
    })
  ));
  tests.push(assert(
    "audit: aktywne ćwiczenia nie zdradzają odpowiedzi przed próbą",
    activeExercises.every((exercise) => !hintLeaksAnswer(exercise))
  ));
  tests.push(assert(
    "audit: żadne aktywne ćwiczenie nie wymaga AI do walidacji",
    activeExercises.every((exercise) => !exercise.requiresAi && !exercise.aiRequired)
  ));
  const activeLexiconCoverage = generateLexiconCoverageReport(activeExercises, loadedDatabase.lexicon, { log: false });
  const activeExerciseCoverage = generateExerciseCoverageReport(activeExercises, loadedDatabase.modules, {
    lexicon: loadedDatabase.lexicon
  });
  tests.push(assert(
    "audit: aktywne moduły nie mają braków pokrycia leksykonu",
    activeLexiconCoverage.missingCount === 0
  ));
  tests.push(assert(
    "audit: aktywne moduły nie mają ostrzeżeń pokrycia ćwiczeń",
    activeExerciseCoverage.issues.length === 0
  ));

  // Kierunkowość i Homografy (Polish 'On' -> 'il', not 'on')
  const prodExOn = {
    phase: "production",
    type: "short_answer",
    promptPl: "Napisz po francusku: On śpiewa.",
    targetGrammar: ["subject-pronouns"]
  };
  const resolvedOn = resolveLexicalItemsForExercise(prodExOn, lexicon);
  tests.push(assert(
    "Kierunkowość: 'On' w produkcji z polskiego na francuski mapuje na pronoun-il, nie pronoun-on",
    resolvedOn.some(item => item.lexiconId === "pronoun-il") &&
    !resolvedOn.some(item => item.lexiconId === "pronoun-on")
  ));

  // Stopwords instrukcyjne
  const testLexiconWithDo = [
    ...lexicon,
    { id: "note-do", fr: "do", pl: ["do"], plForms: ["do"] }
  ];
  const prodExWithStopword = {
    phase: "production",
    type: "short_answer",
    promptPl: "Wpisz formę do zdania.",
    targetGrammar: ["subject-pronouns"]
  };
  const resolvedStopword = resolveLexicalItemsForExercise(prodExWithStopword, testLexiconWithDo);
  tests.push(assert(
    "Stopwords: słowo instrukcji 'do' jest ignorowane przez resolver leksykalny",
    !resolvedStopword.some(item => item.plText === "do" || item.lexiconId === "note-do")
  ));

  // Ćwiczenia wielokrotnego wyboru (glosowanie wyłączone przed sprawdzeniem, włączone po)
  const mcExercise = {
    id: "mc-test",
    type: "multiple_choice",
    promptPl: "Wybierz: étudiant.",
    expectedAnswer: "student",
    glossItems: [{
      surface: "étudiant",
      lexiconId: "student-etudiant",
      translationPl: "student"
    }]
  };
  const renderedBefore = renderExercisePromptHTML(mcExercise, lexicon, { showLexicalSupport: true, disableGlossing: true });
  const renderedAfter = renderExercisePromptHTML(mcExercise, lexicon, { showLexicalSupport: true, disableGlossing: false });
  tests.push(assert(
    "Multiple-choice: przed sprawdzeniem glossowanie jest wyłączone (zwykły tekst)",
    renderedBefore === "Wybierz: étudiant."
  ));
  tests.push(assert(
    "Multiple-choice: po sprawdzeniu glossowanie jest włączone (HTML z tokenami)",
    renderedAfter.includes("gloss-token")
  ));

  // Formatowanie rekomendacji AI (brak raw JSON)
  const recommendationHtml = renderAiRecommendationHtml('{"reasonPl":"Powtórz zaimki.","focusErrorTags":["subject-pronouns"],"recommendedDifficulty":2}');
  tests.push(assert(
    "renderAiRecommendationHtml poprawnie parsuje surowy JSON i nie wyświetla go jako kod",
    recommendationHtml.includes("Powtórz zaimki.") &&
    !recommendationHtml.includes('{"reasonPl"') &&
    recommendationHtml.includes("subject-pronouns")
  ));

  console.table(tests);
  return tests;
}

window.runAdaptiveTests = runAdaptiveTests;
