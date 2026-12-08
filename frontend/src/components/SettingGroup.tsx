import type { ReactNode } from "react"
import { cn } from "@/components/ui"

/*
  TERRA's settings parts (components/shell/settingsParts.tsx there), copied
  value for value. SETTINGS ARE GROUPED INTO CARDS, ONE ROW PER SETTING: what
  it is and what it does on the left, the control on the right, so the eye runs
  down one column of names and another of states.
*/

/** A card on the page's ground: the ink a step below the frame, a hairline at the line colour. */
export const SETTING_CARD =
  "rounded-md border border-[rgb(var(--p-line)/0.45)] bg-[rgb(var(--p-ink))]"

export function SettingGroup({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="mt-10 first:mt-0">
      <h3 className="text-heading font-medium text-foreground">{title}</h3>
      {description && (
        <p className="mt-0.5 max-w-prose text-label text-muted-foreground">
          {description}
        </p>
      )}
      <div
        className={cn(SETTING_CARD, "mt-3 divide-y divide-[rgb(var(--p-line)/0.3)]")}
      >
        {children}
      </div>
    </section>
  )
}

export function SettingRow({
  title,
  description,
  children,
  stacked = false,
}: {
  title: string
  description?: ReactNode
  children?: ReactNode
  /** The control under the text, for one wider than the column beside it. */
  stacked?: boolean
}) {
  return (
    <div
      className={cn(
        "flex gap-x-8 gap-y-3 px-5 py-4",
        stacked ? "flex-col" : "flex-wrap items-center justify-between"
      )}
    >
      <div className={cn("min-w-0", !stacked && "flex-1 basis-72")}>
        <p className="text-read font-medium text-foreground">{title}</p>
        {description && (
          <div className="mt-0.5 max-w-prose text-label text-muted-foreground">
            {description}
          </div>
        )}
      </div>
      {children !== undefined && (
        <div className={cn("min-w-0", !stacked && "shrink-0")}>{children}</div>
      )}
    </div>
  )
}
