import type { ReactNode } from "react"
import type { Option } from "@/lib/types"
import { cn } from "@/components/ui"

/*
  A closed list as a row of buttons. The chosen answer lights on the
  accent's plate, the surface TERRA keeps for a chosen value, as the
  categories of the point form do.
*/
const CHIP =
  "inline-flex h-7 shrink-0 items-center rounded-sm border px-2 text-label transition-colors focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
const ON = "border-primary/80 bg-accent-dim text-foreground"
const OFF =
  "border-line/40 bg-control text-foreground/90 hover:bg-hover hover:text-foreground"

/** One answer from a closed list; pressing the chosen one clears it. */
export function Choices({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string
  options: Option[]
  value: string
  onChange: (id: string) => void
  disabled?: boolean
}) {
  return (
    <ChoiceGroup label={label}>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
        {options.map((o) => {
          const on = value === o.id
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(on ? "" : o.id)}
              className={cn(CHIP, on ? ON : OFF)}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </ChoiceGroup>
  )
}

/** A chip that can be on or off, for lists where several answers hold. */
export function ToggleChip({
  on,
  onToggle,
  children,
  disabled,
}: {
  on: boolean
  onToggle: () => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      disabled={disabled}
      onClick={onToggle}
      className={cn(CHIP, on ? ON : OFF)}
    >
      {children}
    </button>
  )
}

/** A question of the form: its label over its answers. */
export function ChoiceGroup({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-label text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="text-meta text-muted-foreground">{hint}</span>}
    </div>
  )
}
