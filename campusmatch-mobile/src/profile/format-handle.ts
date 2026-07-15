export function formatHandle(value?: string | null, fallback?: string | null): string | undefined {
  const raw = (value ?? fallback ?? "").trim();
  if (!raw) return undefined;
  return raw.startsWith("@") ? raw : `@${raw}`;
}
