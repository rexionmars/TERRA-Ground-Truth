import { useState } from "react"
import { CaretDown, LineEye, LineEyeOff } from "@/components/icons"
import { cn } from "@/components/ui"
import { TAXONOMY, type TaxonomyGroup } from "@/lib/taxonomy"

/**
 * The classes of the field sheet, grouped. A class is chosen for the next mark
 * by pressing its name; its eye, and the group's, only decide what the canvas
 * draws — a hidden class keeps every mark it already holds.
 */
export function TaxonomyPanel({
  activeClass,
  onActiveClass,
  hidden,
  onToggleClass,
  onToggleGroup,
  onShowAll,
}: {
  activeClass: string
  onActiveClass: (key: string) => void
  /** the classes whose marks the canvas does not draw */
  hidden: Set<string>
  onToggleClass: (key: string) => void
  onToggleGroup: (group: TaxonomyGroup) => void
  onShowAll: () => void
}) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const fold = (key: string) =>
    setCollapsed((list) => {
      const next = new Set(list)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  return (
    <section aria-label="Taxonomy">
      <div className="flex h-8 items-center gap-2 px-3">
        <span className="eyebrow flex-1">Taxonomy</span>
        {hidden.size > 0 && (
          <button
            type="button"
            onClick={onShowAll}
            className="rounded-sm text-meta text-muted-foreground hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
          >
            Show all
          </button>
        )}
      </div>
      {TAXONOMY.map((group) => {
        const shown = group.classes.every((c) => !hidden.has(c.key))
        const open = !collapsed.has(group.key)
        return (
          <div key={group.key} className="pb-0.5">
            <div className="flex h-7 items-center gap-1 pr-1">
              <button
                type="button"
                onClick={() => fold(group.key)}
                aria-expanded={open}
                className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-sm pl-2 text-left hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
              >
                <CaretDown
                  className={cn(
                    "size-3 shrink-0 text-muted-foreground transition-transform",
                    !open && "-rotate-90"
                  )}
                />
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-xs"
                  style={{ backgroundColor: group.color }}
                />
                <span className="eyebrow truncate">{group.label}</span>
              </button>
              <EyeButton
                hidden={!shown}
                label={`${shown ? "Hide" : "Show"} ${group.label.toLowerCase()}`}
                onToggle={() => onToggleGroup(group)}
              />
            </div>
            {open &&
              group.classes.map((c) => {
                const isHidden = hidden.has(c.key)
                return (
                  <div
                    key={c.key}
                    className={cn(
                      "flex items-center gap-1 pr-1",
                      activeClass === c.key && "bg-selected"
                    )}
                  >
                    <button
                      type="button"
                      aria-pressed={activeClass === c.key}
                      onClick={() => onActiveClass(c.key)}
                      className="flex h-7 min-w-0 flex-1 items-center gap-2 pr-1 pl-7 text-left focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-xs border border-black/30"
                        style={{ backgroundColor: c.color }}
                      />
                      <span
                        className={cn(
                          "truncate text-label",
                          isHidden
                            ? "text-muted-foreground line-through"
                            : "text-foreground"
                        )}
                      >
                        {c.label}
                      </span>
                    </button>
                    <EyeButton
                      hidden={isHidden}
                      label={`${isHidden ? "Show" : "Hide"} ${c.label.toLowerCase()}`}
                      onToggle={() => onToggleClass(c.key)}
                    />
                  </div>
                )
              })}
          </div>
        )
      })}
    </section>
  )
}

function EyeButton({
  hidden,
  label,
  onToggle,
}: {
  hidden: boolean
  label: string
  onToggle: () => void
}) {
  const Glyph = hidden ? LineEyeOff : LineEye
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={!hidden}
      title={label}
      onClick={onToggle}
      className="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Glyph className="size-3.5" />
    </button>
  )
}
