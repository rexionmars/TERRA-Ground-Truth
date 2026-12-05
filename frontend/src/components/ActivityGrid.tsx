import { useMemo } from "react"
import { activityGrid, level, WEEKS } from "@/lib/activity"
import { cn } from "@/components/ui"

/*
  The five steps of TERRA Earth Observation's ActivityGrid, copied value for
  value: the idle step on the line's channels, then the accent filled at 45,
  62, 80 and 100 per cent. The idle step reaches through to --p-line rather
  than the line scale; TERRA's component says why.
*/
const LEVEL_CLASS = [
  "bg-[rgb(var(--p-line))]",
  "bg-primary/45",
  "bg-primary/[0.62]",
  "bg-primary/80",
  "bg-primary",
]

/**
 * A year of the account's saves, one square per day (lib/activity.ts).
 * Columns are weeks and rows are weekdays, so the eye reads across the year.
 */
export function ActivityGrid({
  counts,
  since,
}: {
  counts: Record<string, number>
  /** The first day the counts were read from, YYYY-MM-DD. */
  since: string
}) {
  const { weeks, months, total } = useMemo(
    () => activityGrid(counts, new Date(), since),
    [counts, since]
  )
  return (
    <div className="flex flex-col gap-2">
      <p className="text-body text-muted-foreground">
        <span className="telemetry text-foreground">{total}</span>{" "}
        {total === 1 ? "save" : "saves"} in the last year
      </p>
      {/* Sized by the width it is given, so the year fits without a scrollbar. */}
      <div className="flex gap-1.5">
        <div className="mt-[0.85rem] grid shrink-0 grid-rows-7 gap-[2px]">
          {["", "Mon", "", "Wed", "", "Fri", ""].map((d, i) => (
            <span
              key={i}
              className="telemetry flex items-center pr-1 text-micro text-muted-foreground"
            >
              {d}
            </span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="relative h-[0.7rem]">
            {months.map((m) => (
              <span
                key={`${m.col}-${m.label}`}
                className="telemetry absolute top-0 -translate-x-1/2 text-micro text-muted-foreground"
                style={{ left: `${((m.col + 0.5) / WEEKS) * 100}%` }}
              >
                {m.label}
              </span>
            ))}
          </div>
          <div
            className="grid gap-[2px]"
            style={{ gridTemplateColumns: `repeat(${WEEKS}, minmax(0, 1fr))` }}
          >
            {weeks.map((col, w) => (
              <div key={w} className="grid grid-rows-7 gap-[2px]">
                {col.map((cell) => {
                  // A day not yet come, or before the counts, is a hole: an
                  // empty square would say no save was made on it.
                  if (cell.future || cell.unread)
                    return <span key={cell.iso} className="aspect-square w-full" />
                  const n = counts[cell.iso] ?? 0
                  return (
                    <span
                      key={cell.iso}
                      title={`${cell.iso}: ${n} ${n === 1 ? "save" : "saves"}`}
                      className={cn(
                        "aspect-square w-full rounded-xs",
                        LEVEL_CLASS[level(n)]
                      )}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="telemetry text-micro text-muted-foreground">Fewer</span>
        {LEVEL_CLASS.map((c) => (
          <span key={c} className={cn("size-[9px] rounded-xs", c)} />
        ))}
        <span className="telemetry text-micro text-muted-foreground">More</span>
      </div>
    </div>
  )
}
