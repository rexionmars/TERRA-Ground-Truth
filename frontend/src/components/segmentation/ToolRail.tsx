import {
  LineBlur,
  LineBox,
  LineBrush,
  LineCursor,
  LineEraser,
  LinePan,
  LinePolygon,
  LineZoom,
  type Icon,
} from "@/components/icons"
import { cn } from "@/components/ui"

/** What a press on the image does while a tool is chosen. */
export type Tool =
  "select" | "pan" | "polygon" | "brush" | "eraser" | "box" | "zoom" | "blur"

export interface ToolSpec {
  id: Tool
  label: string
  shortcut: string
  icon: Icon
}

/** The tools in the rail, top to bottom, and the key that reaches each. */
export const TOOLS: ToolSpec[] = [
  { id: "select", label: "Select", shortcut: "V", icon: LineCursor },
  { id: "pan", label: "Pan", shortcut: "H", icon: LinePan },
  { id: "polygon", label: "Polygon", shortcut: "P", icon: LinePolygon },
  { id: "brush", label: "Brush", shortcut: "B", icon: LineBrush },
  { id: "eraser", label: "Eraser", shortcut: "E", icon: LineEraser },
  { id: "box", label: "Bounding box", shortcut: "R", icon: LineBox },
  { id: "zoom", label: "Zoom", shortcut: "Z", icon: LineZoom },
  { id: "blur", label: "Blur faces", shortcut: "F", icon: LineBlur },
]

export function ToolRail({
  tool,
  onSelect,
  allowBlur = true,
  locked = false,
}: {
  tool: Tool
  onSelect: (tool: Tool) => void
  /** whether the frame's image may still be changed */
  allowBlur?: boolean
  /** other tools wait for the pending blur to be applied or canceled */
  locked?: boolean
}) {
  return (
    <div
      role="toolbar"
      aria-label="Image tools"
      aria-orientation="vertical"
      className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-border bg-panel py-2"
    >
      {TOOLS.filter((spec) => allowBlur || spec.id !== "blur").map(
        ({ id, label, shortcut, icon: Glyph }) => (
          <button
            key={id}
            type="button"
            aria-label={label}
            aria-pressed={tool === id}
            title={
              locked && id !== "blur"
                ? "Apply or cancel the blur first"
                : `${label} (${shortcut})`
            }
            disabled={locked && id !== "blur"}
            onClick={() => onSelect(id)}
            className={cn(
              "flex size-8 items-center justify-center rounded-sm text-muted-foreground transition-colors",
              "hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none",
              "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted-foreground",
              tool === id && "bg-accent-dim text-foreground"
            )}
          >
            <Glyph className="size-4" />
          </button>
        )
      )}
    </div>
  )
}
