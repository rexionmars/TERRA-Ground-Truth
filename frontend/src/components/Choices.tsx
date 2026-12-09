import type { ReactNode } from "react"
import type { Option } from "@/lib/types"
import { cn, FieldLabel, inputClass } from "@/components/ui"

const CHIP =
  "inline-flex h-7 shrink-0 items-center rounded-sm border px-2 text-label transition-colors focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
const ON = "border-primary/80 bg-accent-dim text-foreground"
const OFF =
  "border-line/40 bg-control text-foreground/90 hover:bg-hover hover:text-foreground"

/** One answer from a closed list, with an explicit way to clear it. */
export function Choices({
  label,
  options,
  value,
  onChange,
  disabled,
  missing,
}: {
  label: string
  options: Option[]
  value: string
  onChange: (id: string) => void
  disabled?: boolean
  missing?: boolean
}) {
  return (
    <ChoiceGroup label={label} missing={missing}>
      <select
        className={cn(inputClass, "min-w-0")}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Choose…</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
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
  missing,
  children,
}: {
  label: string
  hint?: string
  missing?: boolean
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <FieldLabel label={label} missing={missing} />
      {children}
      {hint && <span className="text-meta text-muted-foreground">{hint}</span>}
    </div>
  )
}
