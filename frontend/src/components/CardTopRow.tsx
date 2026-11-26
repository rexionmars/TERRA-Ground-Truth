import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import { leftPieceExtent, rightPieceExtent } from "@/lib/frameCorners"

/**
 * What a band along the card's top edge needs from the window frame: the card,
 * and the content the right corner piece holds (the path), whose left edge
 * sets where that piece starts.
 */
export const CardTop = createContext<{
  card: HTMLElement | null
  held: HTMLElement | null
}>({ card: null, held: null })

/** How far a band's content keeps from the side of a corner piece, in px. */
const KEEP = 8

/**
 * A band that may lie along the card's top edge, such as a panel's header.
 * Where the panels are laid edge to edge (index.css), the top row of bands
 * meets that edge, and the corner pieces reach down over its ends:
 * such a band moves the window, as the band above the card does elsewhere, and
 * pads its content clear of the pieces. Anywhere else it is left as it is.
 *
 * Measured, because whether a band is in the top row depends on the page and
 * on a notice above the panels, and the pieces move with the rail and the path.
 */
export function useCardTopRow<T extends HTMLElement>(): {
  ref: (el: T | null) => void
  top: boolean
  style: CSSProperties | undefined
} {
  const { card, held } = useContext(CardTop)
  const [el, setEl] = useState<T | null>(null)
  const [clear, setClear] = useState<{ left: number; right: number } | null>(null)

  useLayoutEffect(() => {
    if (!el || !card) return
    const measure = () => {
      const b = el.getBoundingClientRect()
      const c = card.getBoundingClientRect()
      let next: { left: number; right: number } | null = null
      if (Math.abs(b.top - c.top) < 1) {
        const l = leftPieceExtent(c.left)
        const r = held ? rightPieceExtent(held.getBoundingClientRect().left) : null
        next = {
          left: l === null ? 0 : Math.max(0, l - b.left),
          right: r === null ? 0 : Math.max(0, b.right - r),
        }
      }
      setClear((prev) =>
        prev && next && prev.left === next.left && prev.right === next.right
          ? prev
          : next
      )
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    watch.observe(card)
    if (el.parentElement) watch.observe(el.parentElement)
    if (held) watch.observe(held)
    return () => watch.disconnect()
  }, [el, card, held])

  return {
    ref: setEl,
    top: clear !== null,
    style: clear
      ? {
          paddingLeft: clear.left > 0 ? clear.left + KEEP : undefined,
          paddingRight: clear.right > 0 ? clear.right + KEEP : undefined,
        }
      : undefined,
  }
}

/**
 * A band of the card that is not a panel's header, such as the row that names
 * the open record above its panels: drawn on the panels' ground where they are
 * laid edge to edge, and kept clear of the corner pieces as a header is.
 */
export function CardBand({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  const edge = useCardTopRow<HTMLDivElement>()
  return (
    <div
      ref={edge.ref}
      style={edge.style}
      className={["panel-band", className, edge.top && "app-draggable"]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </div>
  )
}
