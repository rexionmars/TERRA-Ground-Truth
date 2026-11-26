import { useEffect, useState } from "react"
import { api } from "@/lib/api"
import type { RecentProject } from "@/lib/types"
import { CaretDown } from "@/components/icons"

const START = "start screen"

/**
 * The project's step of the title bar, which opens the list of recent
 * projects: choosing one opens it, and the last entry goes to the start
 * screen, where every project is listed and a new one is made.
 *
 * As the layer step does, the name is drawn by the step and the system's own
 * menu is opened by a select laid over it, unseen: a select sizes itself to
 * its longest option, so drawn as itself it would leave a gap after a short
 * name.
 */
export function ProjectStep({
  name,
  dir,
  onOpen,
  onStartScreen,
}: {
  name: string
  dir: string
  onOpen: (dir: string) => void
  onStartScreen: () => void
}) {
  const [recent, setRecent] = useState<RecentProject[]>([])
  useEffect(() => {
    void api.recentProjects().then(setRecent)
  }, [dir])
  const others = recent.filter((r) => r.dir !== dir && r.exists)
  return (
    <label
      title={`${dir}\nOther projects`}
      className="app-no-drag relative flex h-6 min-w-0 items-center gap-1.5 rounded-sm px-1.5 text-heading text-muted-foreground focus-within:ring-1 focus-within:ring-ring hover:bg-hover hover:text-foreground"
    >
      <span className="max-w-[16rem] min-w-0 truncate">{name}</span>
      <CaretDown className="size-3 shrink-0" />
      <select
        aria-label="Project"
        className="absolute inset-0 cursor-default opacity-0"
        value={dir}
        onChange={(e) => {
          if (e.target.value === START) onStartScreen()
          else if (e.target.value !== dir) onOpen(e.target.value)
        }}
      >
        <option value={dir}>{name} (open)</option>
        {others.length > 0 && (
          <optgroup label="Recent projects">
            {others.map((r) => (
              <option key={r.dir} value={r.dir}>
                {r.name} — {r.dir}
              </option>
            ))}
          </optgroup>
        )}
        <option value={START}>All projects, or a new one…</option>
      </select>
    </label>
  )
}
