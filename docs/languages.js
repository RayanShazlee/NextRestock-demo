// Counter codes are stable saved preferences. The legacy "hi" choice is Roman Hinglish.
export const languages = Object.freeze([
  { code: "en", tag: "en-IN", name: "English" },
  { code: "es", tag: "es", name: "Español", format: "es-ES" },
  { code: "fr", tag: "fr", name: "Français", format: "fr-FR" },
  { code: "kn", tag: "kn", name: "ಕನ್ನಡ", format: "kn-IN" },
  { code: "hi-IN", tag: "hi-IN", name: "हिन्दी" },
  { code: "hi", tag: "hi-Latn", name: "Roman Hinglish", format: "hi-Latn-IN" },
  { code: "bn", tag: "bn", name: "বাংলা", format: "bn-IN" },
  { code: "mr", tag: "mr", name: "मराठी", format: "mr-IN" },
  { code: "te", tag: "te", name: "తెలుగు", format: "te-IN" },
  { code: "ta", tag: "ta", name: "தமிழ்", format: "ta-IN" },
  { code: "gu", tag: "gu", name: "ગુજરાતી", format: "gu-IN" },
  { code: "ur", tag: "ur", name: "اردو", format: "ur-IN", dir: "rtl" },
  { code: "or", tag: "or", name: "ଓଡ଼ିଆ", format: "or-IN" },
  { code: "ml", tag: "ml", name: "മലയാളം", format: "ml-IN" },
  { code: "pa", tag: "pa-Guru", name: "ਪੰਜਾਬੀ", format: "pa-Guru-IN" },
  { code: "as", tag: "as", name: "অসমীয়া", format: "as-IN" },
].map(Object.freeze));

const byCode = new Map(languages.map((language) => [language.code, language]));

export const supportsLanguage = (code) => byCode.has(code);
export const languageInfo = (code) => byCode.get(code) || byCode.get("en");
export function localeTag(code) {
  const language = languageInfo(code);
  return language.format || language.tag;
}

export function resolveLanguage(saved, preferences = []) {
  if (supportsLanguage(saved)) return saved;
  for (const preference of preferences) {
    if (typeof preference !== "string") continue;
    const parts = preference.trim().toLowerCase().replaceAll("_", "-").split("-");
    const base = parts[0];
    if (base === "hi") return parts[1] === "latn" ? "hi" : "hi-IN";
    // Punjabi in Pakistan normally uses Shahmukhi; allow an explicit Gurmukhi preference.
    if (base === "pa" && (["arab", "latn", "pk"].includes(parts[1]))) continue;
    if (supportsLanguage(base)) return base;
  }
  return "en";
}
