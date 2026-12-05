import {
  LineExplore,
  LineFolderOpen,
  LineImagery,
  LineLabelsHide,
  LineLabelsShow,
  User,
  type Icon,
} from "@/components/icons"
import { useAccount } from "@/components/AccountProvider"
import { useNavigation } from "@/components/Navigation"
import { cn } from "@/components/ui"
import { RESERVES_TRAFFIC_LIGHTS } from "@/components/WindowFrame"
import { initials } from "@/lib/format"
import { usePersisted } from "@/lib/persist"

/**
 * Where a reader can go, as against what they can do where they are: TERRA's
 * rail (ShellRail there), down the left of the window on the frame's ground,
 * so it is the frame's left side and carries no edge of its own. Closed, it is
 * a column of glyphs 52 px wide, each named in its tooltip; open, 208 px with
 * the names beside them. The choice is kept per machine.
 *
 * The places: the projects (the start screen) and the open project. At the
 * foot, the control that shows the names, and the account, which opens
 * Settings on the profile; with nobody signed in, the profile signs in.
 *
 * The width changes at once, not over a transition: the maps beside the rail
 * take the width it leaves, and a WebGL canvas resizes its drawing buffer on
 * every change of width.
 */
export function Rail() {
  const [open, setOpen] = usePersisted("rail-open", false)
  const nav = useNavigation()
  const { user } = useAccount()
  const project = nav.project
  const video = project?.info.kind === "video_frames"
  return (
    <nav
      aria-label="Application"
      className={cn(
        "app-no-drag flex h-full shrink-0 flex-col bg-app",
        open ? "w-52" : "w-[3.25rem]"
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        {/*
          The first button starts 8 px below the traffic lights on macOS, and
          level with the card's top edge elsewhere.
        */}
        <div
          className={cn(
            "flex min-h-0 flex-1 flex-col overflow-y-auto pb-1",
            RESERVES_TRAFFIC_LIGHTS ? "pt-10" : "pt-2",
            open ? "px-2" : "items-center"
          )}
        >
          <RailButton
            icon={LineFolderOpen}
            label="Projects"
            title="Projects: open one of yours, or make a new one"
            open={open}
            active={nav.place === "projects"}
            onClick={nav.goProjects}
          />
          {project && (
            <RailButton
              icon={video ? LineImagery : LineExplore}
              label={project.info.name}
              title={`${project.info.name}: ${video ? "the video frames" : "the points to check"}`}
              open={open}
              active={nav.place === "project"}
              onClick={nav.goProject}
            />
          )}
          <div className="flex-1" />
          {/*
            The rail's own control, on the rail: it changes nothing but the
            rail. Its glyph points the way the next press goes, and it keeps
            its place at the foot, so the press that opens the rail leaves it
            under the pointer for the press that closes it.
          */}
          <RailButton
            icon={open ? LineLabelsHide : LineLabelsShow}
            label={open ? "Hide the labels" : "Show the labels"}
            open={open}
            onClick={() => setOpen(!open)}
          />
        </div>

        <div
          className={cn("flex shrink-0 pt-1 pb-2", open ? "px-2" : "justify-center")}
        >
          <button
            type="button"
            onClick={() => nav.goSettings("profile")}
            title={user ? "Settings" : "Sign in"}
            aria-label={user ? "Settings" : "Sign in"}
            aria-current={nav.place === "settings" ? "page" : undefined}
            className={cn(
              "flex h-9 items-center rounded-md text-foreground transition-colors",
              open ? "w-full gap-3 px-1" : "w-9 justify-center",
              nav.place === "settings"
                ? "bg-[rgb(var(--p-surface-raised))]"
                : "hover:bg-hover"
            )}
          >
            <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded-md bg-[rgb(var(--p-surface-raised))] text-label font-medium">
              {user?.avatar_uri ? (
                <img src={user.avatar_uri} alt="" className="size-full object-cover" />
              ) : user?.display_name ? (
                initials(user.display_name)
              ) : (
                <User className="size-4 text-muted-foreground" />
              )}
            </span>
            {open && (
              <span className="truncate text-read">
                {user?.display_name || "Sign in"}
              </span>
            )}
          </button>
        </div>
      </div>
    </nav>
  )
}

/**
 * Round: a circle beside the closed rail and a pill beside the open one, so a
 * place on the rail reads as a stop on a line rather than as a control's box.
 * The place the reader is at takes a ground and not the accent, which the
 * palette spends on what can be acted on.
 */
function RailButton({
  icon: Glyph,
  label,
  title,
  open,
  active = false,
  onClick,
}: {
  icon: Icon
  label: string
  /** The tooltip, where it has to say more than the label. */
  title?: string
  open: boolean
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      title={title ?? label}
      aria-label={title ?? label}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "relative flex h-9 shrink-0 items-center rounded-full text-foreground transition-colors",
        open ? "w-full gap-3 px-2.5" : "w-9 justify-center",
        active ? "bg-[rgb(var(--p-surface-raised))]" : "hover:bg-hover"
      )}
    >
      <Glyph className="size-[1.125rem] shrink-0" />
      {open && <span className="truncate text-read">{label}</span>}
    </button>
  )
}
