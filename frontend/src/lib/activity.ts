/*
  A year of an account's saves, one square per day, as TERRA Earth
  Observation's ActivityGrid draws its runs. What a square counts is a SAVE: a
  row of an answer's or a frame's history, made while the account was signed in.
  It is not a measure of work done, and the label says "saves".
*/

export const WEEKS = 53
const DAY_MS = 86_400_000

/** A local calendar date as YYYY-MM-DD, as the Go side groups on. */
export function localISO(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, "0")
  const day = `${d.getDate()}`.padStart(2, "0")
  return `${d.getFullYear()}-${m}-${day}`
}

/**
 * Five steps, quiet to loud: thresholds rather than a scale of the maximum,
 * so one day of a hundred saves does not flatten every ordinary day to the
 * lowest step. TERRA's thresholds are for runs, of which a day holds a few;
 * a day of checking points holds tens of saves, so these are ten times theirs.
 */
export function level(count: number): number {
  if (count <= 0) return 0
  if (count <= 10) return 1
  if (count <= 30) return 2
  if (count <= 60) return 3
  return 4
}

export interface ActivityCell {
  iso: string
  /** After today: drawn as a hole, since nothing has happened on it yet. */
  future: boolean
  /** Before the first day the counts cover: drawn as a hole, not as no saves. */
  unread: boolean
}

export interface ActivityGridModel {
  weeks: ActivityCell[][]
  months: { col: number; label: string }[]
  total: number
}

/**
 * The grid, ending on the week of `today` and starting on the Sunday that
 * keeps every column a whole week. Columns are weeks and rows are weekdays.
 * `since` is the first day the counts were read from; a day before it is
 * drawn as a hole, since an empty square would say no save was made.
 */
export function activityGrid(
  counts: Record<string, number>,
  today: Date,
  since: string,
  monthLabel: (d: Date) => string = (d) =>
    d.toLocaleDateString(undefined, { month: "short" })
): ActivityGridModel {
  const day = new Date(today)
  day.setHours(0, 0, 0, 0)
  const end = new Date(day.getTime() + (6 - day.getDay()) * DAY_MS)
  const start = new Date(end.getTime() - (WEEKS * 7 - 1) * DAY_MS)
  const weeks: ActivityCell[][] = []
  const months: { col: number; label: string }[] = []
  let seenMonth = -1
  let total = 0
  for (let w = 0; w < WEEKS; w++) {
    const col: ActivityCell[] = []
    for (let d = 0; d < 7; d++) {
      // Built from the calendar rather than by adding milliseconds, so a
      // change to or from summer time does not repeat or skip a day.
      const date = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + w * 7 + d
      )
      const iso = localISO(date)
      const future = date.getTime() > day.getTime()
      const unread = iso < since
      if (!future && !unread) total += counts[iso] ?? 0
      col.push({ iso, future, unread })
      if (d === 0 && date.getMonth() !== seenMonth) {
        seenMonth = date.getMonth()
        months.push({ col: w, label: monthLabel(date) })
      }
    }
    weeks.push(col)
  }
  return { weeks, months, total }
}
