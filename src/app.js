import { loadGrammarDatabase } from "./database.js";
import { LessonEngine } from "./lessonEngine.js";
import { ProgressStore } from "./progressStore.js";
import { UI } from "./ui.js";

async function bootstrap() {
  const root = document.querySelector("#app");
  root.innerHTML = `<main class="loading">Ładowanie French Hub v2...</main>`;

  try {
    const grammarDatabase = await loadGrammarDatabase();
    const progressStore = new ProgressStore();
    const engine = new LessonEngine(grammarDatabase, progressStore);
    const ui = new UI({ root, engine, progressStore, grammarDatabase });

    window.FrenchHubV2 = {
      grammarDatabase,
      progressStore,
      engine,
      ui
    };

    ui.renderApp();
  } catch (error) {
    root.innerHTML = `
      <main class="error-state">
        <h1>Nie udało się uruchomić aplikacji</h1>
        <p>${error.message}</p>
      </main>
    `;
  }
}

bootstrap();
