import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import type { Icon } from "@/components/icons"
import { cn } from "@/components/ui"

/*
  TERRA's menus (components/workspace/MenuPopover.tsx there), for the steps of
  the path: a dark plate at the frame's own depth, lightest at its top, with a
  faint edge and a long soft shadow, and its rows set in from that edge so the
  row under the pointer is a rounded plate inside the menu rather than a band
  across it. Text and muted text read at 4.5 or more on both ends of the
  gradient, control and ink (TERRA's contrast.ts).

  Portalled to the body and placed in window coordinates, so no panel clips it,
  and opened under the control that summoned it, flipped above when there is
  no room below.
*/
const MENU_SHELL = "rounded-md border p-1.5 shadow-[0_16px_40px_rgb(0_0_0/0.5)]"
const MENU_SHELL_STYLE = {
  background: "linear-gradient(180deg, rgb(var(--p-control)), rgb(var(--p-ink)))",
  borderColor: "rgb(var(--p-line) / 0.55)",
} as const

const MENU_ITEM = "[role^='menuitem']:not(:disabled)"

/**
 * The arrows walk the rows, as in a menu. Every key stops here: the page's
 * single-letter keys (G for Google Maps, J for the next record) must not act
 * while a menu has the focus.
 */
function onMenuKeys(e: React.KeyboardEvent<HTMLDivElement>) {
  e.stopPropagation()
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(MENU_ITEM))
  if (!items.length) return
  e.preventDefault()
  const i = items.indexOf(document.activeElement as HTMLElement)
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? items.length - 1
        : e.key === "ArrowDown"
          ? (i + 1) % items.length
          : (i - 1 + items.length) % items.length
  items[next].focus()
}

export function MenuPopover({
  open,
  onOpenChange,
  trigger,
  align = "start",
  widthRem = 15,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: (props: {
    ref: (el: HTMLElement | null) => void
    onClick: () => void
    "aria-expanded": boolean
    "aria-haspopup": "menu"
  }) => ReactNode
  /** Which edge of the trigger the menu lines up with. */
  align?: "start" | "end"
  widthRem?: number
  children: ReactNode
}) {
  const anchorRef = useRef<HTMLElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)

  /*
    Measured after layout, before the browser paints: the menu's own size
    decides whether it flips or slides, and a frame drawn at the wrong place
    first would read as a jump.
  */
  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const a = anchorRef.current?.getBoundingClientRect()
    const p = panelRef.current
    if (!a || !p) return
    const pad = 6
    const w = p.offsetWidth
    const h = p.offsetHeight
    let x = align === "end" ? a.right - w : a.left
    let y = a.bottom + 2
    if (y + h > window.innerHeight - pad) {
      const above = a.top - h - 2
      if (above > pad) y = above
    }
    x = Math.min(Math.max(pad, x), Math.max(pad, window.innerWidth - w - pad))
    y = Math.min(Math.max(pad, y), Math.max(pad, window.innerHeight - h - pad))
    setPos({ x, y })
  }, [open, align])

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      const t = e.target as Node
      if (panelRef.current?.contains(t) || anchorRef.current?.contains(t)) return
      onOpenChange(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      e.stopPropagation()
      e.preventDefault()
      onOpenChange(false)
      anchorRef.current?.focus()
    }
    window.addEventListener("pointerdown", away, true)
    window.addEventListener("keydown", esc, true)
    return () => {
      window.removeEventListener("pointerdown", away, true)
      window.removeEventListener("keydown", esc, true)
    }
  }, [open, onOpenChange])

  // The first row takes the focus once the menu is placed, so the arrows walk it at once.
  useEffect(() => {
    if (open && pos)
      panelRef.current
        ?.querySelector<HTMLElement>(MENU_ITEM)
        ?.focus({ preventScroll: true })
  }, [open, pos])

  return (
    <>
      {trigger({
        ref: (el) => {
          anchorRef.current = el
        },
        onClick: () => onOpenChange(!open),
        "aria-expanded": open,
        "aria-haspopup": "menu",
      })}
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="menu"
            onKeyDown={onMenuKeys}
            className={cn(MENU_SHELL, "app-no-drag fixed z-60")}
            style={{
              ...MENU_SHELL_STYLE,
              left: pos?.x ?? -9999,
              top: pos?.y ?? -9999,
              width: `${widthRem}rem`,
              visibility: pos ? "visible" : "hidden",
            }}
          >
            {children}
          </div>,
          document.body
        )}
    </>
  )
}

/** One row of a menu: a glyph or the mark of the current choice, a label, a note. */
export function MenuItem({
  icon: Glyph,
  label,
  note,
  checked,
  disabled,
  title,
  onSelect,
}: {
  icon?: Icon
  label: string
  /** A value or a path, set at the right end. */
  note?: string
  /** The current choice, marked with the accent's square. */
  checked?: boolean
  disabled?: boolean
  title?: string
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={title}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-body transition-colors",
        disabled
          ? "cursor-not-allowed text-muted-foreground/40"
          : "text-foreground outline-none hover:bg-hover focus-visible:bg-hover"
      )}
    >
      {/* A slot whether or not there is a glyph, so the labels of a mixed menu line up. */}
      <span className="flex size-3 shrink-0 items-center justify-center">
        {checked ? (
          <span className="size-1.5 rounded-xs bg-accent" aria-hidden />
        ) : Glyph ? (
          <Glyph className="size-3 text-muted-foreground" />
        ) : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {note && (
        <span className="telemetry max-w-[50%] shrink-0 truncate text-micro text-muted-foreground">
          {note}
        </span>
      )}
    </button>
  )
}

/** A titled group of rows. */
export function MenuGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-0.5">
      <p className="px-2 pt-1 pb-1 text-meta text-muted-foreground">{label}</p>
      {children}
    </div>
  )
}

/** The hairline between groups of rows. */
export function MenuRule() {
  return (
    <div
      className="mx-1 my-1.5 h-px"
      style={{ background: "rgb(var(--p-line) / 0.4)" }}
      aria-hidden
    />
  )
}

/** A line of the muted tone in place of rows, when there are none to show. */
export function MenuNote({ children }: { children: ReactNode }) {
  return <p className="px-2 py-1.5 text-label text-muted-foreground">{children}</p>
}
