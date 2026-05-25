import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkModuleReadiness } from "../../tools/certification/check-module-readiness.mjs";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_ROOT = path.resolve(TEST_DIR, "../..");

async function exists(relativePath) {
  try {
    await access(path.join(WORKSPACE_ROOT, relativePath));
    return true;
  } catch {
    return false;
  }
}

function assert(name, condition) {
  return { name, pass: Boolean(condition) };
}

export async function runCertificationPipelineTests() {
  const templateJson = JSON.parse(await readFile(
    path.join(WORKSPACE_ROOT, "tools/certification/module-spec-template.json"),
    "utf8"
  ));
  const activeReport = await checkModuleReadiness("indefinite-articles");
  const missingReport = await checkModuleReadiness("module-that-does-not-exist");

  return [
    assert("AGENTS.md istnieje", await exists("AGENTS.md")),
    assert("CERTIFY_MODULE.md istnieje", await exists("tools/certification/CERTIFY_MODULE.md")),
    assert("CODEX_CERTIFY_MODULE_PROMPT.md istnieje", await exists("tools/certification/CODEX_CERTIFY_MODULE_PROMPT.md")),
    assert("module-spec-template.json jest poprawnym JSON-em", Array.isArray(templateJson.activationGates)),
    assert("readiness działa dla aktywnego modułu", activeReport.moduleExists && activeReport.status === "active"),
    assert("readiness pokazuje checkpoint aktywnego modułu", activeReport.checkpointPresent),
    assert("readiness obsługuje brak modułu bez wyjątku", missingReport.moduleExists === false && missingReport.warnings.length > 0)
  ];
}

const results = await runCertificationPipelineTests();
console.table(results);
if (results.some((result) => !result.pass)) process.exitCode = 1;

