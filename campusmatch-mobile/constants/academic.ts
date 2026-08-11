/**
 * Academic option lists shared across the app.
 *
 * NOTE: app/profile-setup.tsx currently declares its own local YEAR_OPTIONS
 * with these exact values. The values MUST stay identical, because the search
 * filter matches Profile.year_of_study with an exact (case-insensitive)
 * comparison against whatever profile setup saved. Consolidating profile-setup
 * onto this constant is a safe follow-up cleanup.
 */
export const YEAR_OPTIONS = [
  "Year 1",
  "Year 2",
  "Year 3",
  "Year 4",
  "Year 5",
  "Postgrad",
] as const;

export type YearOption = (typeof YEAR_OPTIONS)[number];