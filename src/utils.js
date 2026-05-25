export const LEARNING_PHASES = ["learn", "recognition", "guided", "production", "checkpoint"];
export const PHASES = [...LEARNING_PHASES, "summary"];

export function normalizeAnswer(value) {
  return String(value ?? "")
    .trim()
    .replace(/[’]/g, "'")
    .replace(/\s+/g, " ")
    .replace(/\.$/, "")
    .toLowerCase();
}

export function stripAccents(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function percentage(value) {
  return `${Math.round(clamp(value, 0, 1) * 100)}%`;
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
