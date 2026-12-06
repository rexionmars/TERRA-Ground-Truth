import {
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
export type Tool = "select" | "pan" | "polygon" | "brush" | "eraser" | "box" | "zoom"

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
]

/** Tools that put marks on the frame, which this build does not draw yet. */
export function isDrawingTool(tool: Tool): boolean {
  return tool === "polygon" || tool === "brush" || tool === "eraser" || tool === "box"
}

export function ToolRail({
  tool,
  onSelect,
}: {
  tool: Tool
  onSelect: (tool: Tool) => void
}) {
  return (
    <div
      role="toolbar"
      aria-label="Image tools"
      aria-orientation="vertical"
      className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-border bg-panel py-2"
    >
      {TOOLS.map(({ id, label, shortcut, icon: Glyph }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          aria-pressed={tool === id}
          title={`${label} (${shortcut})`}
          onClick={() => onSelect(id)}
          className={cn(
            "flex size-8 items-center justify-center rounded-sm text-muted-foreground transition-colors",
            "hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none",
            tool === id && "bg-accent-dim text-foreground"
          )}
        >
          <Glyph className="size-4" />
        </button>
      ))}
    </div>
  )
}
