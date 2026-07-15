export function formatCount(count: number, singular: string, plural: string) {
  const normalizedCount = Number.isFinite(count) ? count : 0;
  return `${normalizedCount} ${normalizedCount === 1 ? singular : plural}`;
}

export function formatStatLabel(count: number, singular: string, plural: string) {
  const normalizedCount = Number.isFinite(count) ? count : 0;
  return normalizedCount === 1 ? singular : plural;
}
