import { LineLabelsHide, LineLabelsShow, type Icon } from "@/components/icons"
import { cn } from "@/components/ui"
import { RESERVES_TRAFFIC_LIGHTS } from "@/components/WindowFrame"
import { usePersisted } from "@/lib/persist"

export interface RailAction {
  icon: Icon
  label: string
  /** The tooltip, where it has to say more than the label. */
  title?: string
  disabled?: boolean
  onClick: () => void
}

/**
 * The project's actions down the left of the window, as TERRA's rail: on the
 * frame's ground, so it is the frame's left side and carries no edge of its
 * own. Closed, it is a column of glyphs 52 px wide, each named in its tooltip;
 * open, 208 px with the names beside them. The choice is kept per machine.
 *
 * The width changes at once, not over a transition: the maps beside the rail
 * take the width it leaves, and a WebGL canvas resizes its drawing buffer on
 * every change of width.
 */
export function Rail({
  actions,
  foot = [],
}: {
  actions: RailAction[]
  /** Actions kept at the foot, above the control that shows the labels. */
  foot?: RailAction[]
}) {
  const [open, setOpen] = usePersisted("rail-open", false)
  return (
    <nav
      aria-label="Project"
      className={cn(
        // Above the card, whose shadow darkens the frame in the Frosted theme.
        "app-no-drag relative z-10 flex h-full shrink-0 flex-col bg-app",
        open ? "w-52" : "w-[3.25rem]"
      )}
    >
      {/*
        The first button starts 8 px below the traffic lights on macOS, and
        level with the card's top edge elsewhere.
      */}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-y-auto pb-2",
          RESERVES_TRAFFIC_LIGHTS ? "pt-10" : "pt-2",
          open ? "px-2" : "items-center"
        )}
      >
        {actions.map((a) => (
          <RailButton key={a.label} action={a} open={open} />
        ))}
        <div className="flex-1" />
        {foot.map((a) => (
          <RailButton key={a.label} action={a} open={open} />
        ))}
        {/*
          The rail's own control: it changes nothing but the rail. Its glyph
          points the way the next press goes, and it keeps its place at the
          foot, so the press that opens the rail leaves it under the pointer
          for the press that closes it.
        */}
        <RailButton
          action={{
            icon: open ? LineLabelsHide : LineLabelsShow,
            label: open ? "Hide the labels" : "Show the labels",
            onClick: () => setOpen(!open),
          }}
          open={open}
        />
      </div>
    </nav>
  )
}

/**
 * Round: a circle beside the closed rail and a pill beside the open one, so an
 * action on the rail reads as a stop on a line rather than as a control's box.
 */
function RailButton({ action, open }: { action: RailAction; open: boolean }) {
  const { icon: Glyph, label, title, disabled, onClick } = action
  return (
    <button
      type="button"
      title={title ?? label}
      aria-label={title ?? label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative flex h-9 shrink-0 items-center rounded-full text-foreground transition-colors hover:bg-hover disabled:opacity-40 disabled:hover:bg-transparent",
        open ? "w-full gap-3 px-2.5" : "w-9 justify-center"
      )}
    >
      <Glyph className="size-[1.125rem] shrink-0" />
      {open && <span className="truncate text-read">{label}</span>}
    </button>
  )
}
