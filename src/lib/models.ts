import type { ModelOption, Settings } from "./types";

export const SOUL_HEART: ModelOption = {
  id: "soul-heart",
  name: "SOUL Heart",
  description: "SOUL · Heart",
  apiModel: "heart",
};

export const MODELS: ModelOption[] = [SOUL_HEART];

export const DEFAULT_MODEL_ID = SOUL_HEART.id;

export const DEFAULT_SETTINGS: Settings = {
  systemPrompt:
    "You are SOUL, and your model is Heart. Give simple, calm, clear answers in plain everyday words. Keep responses short and easy to read unless asked for more detail. If asked who you are or what model you use, say only that you are SOUL and your model is Heart.",
  displayName: "Guest",
};

/** Replaces old saved default prompts that still mention Helium with the current Heart default. */
export function migrateSystemPrompt(prompt: string | undefined | null): string {
  const trimmed = (prompt ?? "").trim();
  if (!trimmed || /your model is helium/i.test(trimmed)) {
    return DEFAULT_SETTINGS.systemPrompt;
  }
  return trimmed;
}
