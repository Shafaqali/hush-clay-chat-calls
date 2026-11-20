export const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@+/, "").toLowerCase();
}

export function validateUsername(input: string): string | null {
  const u = normalizeUsername(input);
  if (u.length < 3) return "At least 3 characters";
  if (u.length > 20) return "At most 20 characters";
  if (!USERNAME_RE.test(u)) return "Only letters, numbers and underscores";
  return null;
}

export function isEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());
}

export type PasswordStrength = { score: 0 | 1 | 2 | 3 | 4; label: string; ok: boolean; hint?: string | undefined };

/** Minimum: 8+ characters with at least one letter and one number. */
export function passwordStrength(pw: string): PasswordStrength {
  if (!pw) return { score: 0, label: "", ok: false };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  const ok = pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
  let hint: string | undefined;
  if (pw.length < 8) hint = "Use at least 8 characters";
  else if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) hint = "Mix letters and numbers";
  const s = Math.min(4, Math.max(ok ? 1 : 0, score)) as PasswordStrength["score"];
  const labels = ["Too weak", "Weak", "Fair", "Good", "Strong"];
  return { score: s, label: ok ? (labels[s] ?? "") : "Too weak", ok, hint };
}

export const PIN_MIN = 4;
export const PIN_MAX = 8;

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN},${PIN_MAX}}$`).test(pin);
}
