// Khud utarna: photos, videos, awaz aur files mein se kaun si cheezein chat khulte hi khud utar jayen. Sirf is device par.
export type AutoKind = 'photos' | 'videos' | 'voice' | 'files';
export type Auto = Record<AutoKind, boolean>;
export const AUTO_KINDS: AutoKind[] = ['photos', 'videos', 'voice', 'files'];

const KEY = 'baithak.auto';
/** Likha hua kharab ya adhoora ho to jo samajh aaye wohi lete hain, baqi "on": shuru mein sab kuch khud utarta hai. */
export function autoFrom(raw: string | null): Auto {
  let saved: Partial<Record<AutoKind, unknown>> = {};
  try { const v: unknown = JSON.parse(raw ?? 'null'); if (v && typeof v === 'object') saved = v; } catch { /* kharab likhai: sab on */ }
  return Object.fromEntries(AUTO_KINDS.map((k) => [k, saved[k] !== false])) as Auto;
}
export const autoDownload = {
  get: () => autoFrom(typeof window === 'undefined' ? null : localStorage.getItem(KEY)),
  set: (auto: Auto) => localStorage.setItem(KEY, JSON.stringify(auto)),
};
/** "Kam data" (lessData) sab se upar hai: woh on ho to kuch bhi khud nahi utarta. */
export const autoOn = (s: { auto: Auto; lessData: boolean }, kind: AutoKind) => !s.lessData && s.auto[kind];
