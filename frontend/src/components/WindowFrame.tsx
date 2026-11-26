import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import { api } from "@/lib/api"
import {
  CARD_RADIUS,
  FRAME_EDGE,
  FRAME_REACH,
  leftCorner,
  rightCorner,
} from "@/lib/frameCorners"
import type { RecentProject } from "@/lib/types"
import {
  CaretRight,
  LineSettings,
  LineSignIn,
  LineSignOut,
  User,
  type Icon,
} from "@/components/icons"
import { useAccount } from "@/components/AccountProvider"
import { CardTop } from "@/components/CardTopRow"
import { MenuGroup, MenuItem, MenuNote, MenuPopover, MenuRule } from "@/components/Menu"
import { useNavigation } from "@/components/Navigation"
import { cn } from "@/components/ui"

/*
  The window's traffic lights. main.go hides the title bar on macOS, as TERRA
  does, and the lights are then drawn over the page: centred 16 pt down and
  ending 69 pt in, measured by TERRA on macOS 26. Elsewhere the platform draws
  its own frame above the page, and nothing is reserved for them.
*/
export const RESERVES_TRAFFIC_LIGHTS = /Mac/i.test(navigator.platform)

/**
 * The window as TERRA draws it: a frame of the window's own ground around one
 * card, the same 8 px at the top, the right and the foot, with the rail as its
 * left side. The frame reaches down into the card's top corners to hold the
 * traffic lights and the path that says where the reader is (FrameCorners).
 *
 * The card's content starts below the depth those pieces reach, so nothing
 * under them is covered; the band above it moves the window, as the title bar
 * did. A page whose card holds only panels says so (`panels`), and its panels
 * are laid edge to edge from the card's top edge (index.css); their headers
 * then move the window and keep clear of the pieces themselves (CardTopRow).
 */
export function WindowFrame({
  path = [],
  pathEnd,
  rail,
  panels = false,
  children,
}: {
  /** The steps after the application's mark; the last is where the reader is. */
  path?: ReactNode[]
  /** Controls held in the corner after the path. */
  pathEnd?: ReactNode
  /** The rail down the left; none where there is nothing to reach from it. */
  rail?: ReactNode
  /** The card holds only panels, which are laid edge to edge. */
  panels?: boolean
  /** The card's content, laid in a column 8 px apart. */
  children: ReactNode
}) {
  // State rather than refs, so the corners watch the card once it is in the document.
  const [card, setCard] = useState<HTMLElement | null>(null)
  const [held, setHeld] = useState<HTMLDivElement | null>(null)
  return (
    <div className="window-root relative flex h-full flex-col bg-app">
      <FrameCorners card={card} held={held} heldRef={setHeld}>
        <WindowPath steps={path} />
        {pathEnd}
      </FrameCorners>
      <div className="flex min-h-0 min-w-0 flex-1">
        {rail}
        <main
          ref={setCard}
          className={cn(
            "window-card app-no-drag relative m-2 flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-hidden rounded-md bg-field px-2 pt-[calc(var(--frame-reach)+0.5rem)] pb-2",
            rail !== undefined && "ml-0",
            panels && "card-panels"
          )}
          style={{ "--frame-reach": `${FRAME_REACH - FRAME_EDGE}px` } as CSSProperties}
        >
          <div
            aria-hidden
            className="card-drag-band app-draggable absolute inset-x-0 top-0 h-[calc(var(--frame-reach)+0.5rem)]"
          />
          <CardTop.Provider value={{ card, held }}>{children}</CardTop.Provider>
        </main>
      </div>
    </div>
  )
}

/** How far the path keeps in from the card's right edge, in px. */
const HELD_INSET = 10

/**
 * The frame's corner pieces over the card's top corners, with what the right
 * one holds (lib/frameCorners.ts gives the construction).
 *
 * The right piece is set against the window's right edge, as the path is, so
 * a resize moves both together and the piece needs only the path's width,
 * which changes with the names in it. The left piece needs the card's left
 * edge, which moves with the rail. A ResizeObserver on the card and on the path
 * redraws them in the frame either changes.
 *
 * The card comes after this component, and React attaches refs in that order,
 * so a ref read in this component's layout effect is still empty: the card
 * arrives as state, and is watched once it is in the document. Read from a
 * ref, it was never watched, and the right piece kept the window's first width
 * through every resize.
 */
function FrameCorners({
  card,
  held: h,
  heldRef,
  children,
}: {
  card: HTMLElement | null
  /** What the right piece holds, once it is in the document. */
  held: HTMLDivElement | null
  heldRef: (el: HTMLDivElement | null) => void
  children: ReactNode
}) {
  const [cardLeft, setCardLeft] = useState<number | null>(null)
  const [heldWidth, setHeldWidth] = useState<number | null>(null)

  useLayoutEffect(() => {
    if (!card || !h) return
    const measure = () => {
      setCardLeft(card.getBoundingClientRect().left)
      setHeldWidth(h.getBoundingClientRect().width)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(card)
    watch.observe(h)
    return () => watch.disconnect()
  }, [card, h])

  const left =
    cardLeft !== null && RESERVES_TRAFFIC_LIGHTS ? leftCorner(cardLeft) : null
  /*
    The right piece in a box of its own at the window's right edge, wide enough
    for the path, its clearance and the piece's side; the card's right edge is
    FRAME_EDGE in from the box's right.
  */
  const span = heldWidth === null ? 0 : Math.ceil(heldWidth) + 64
  const right =
    heldWidth === null
      ? null
      : rightCorner(span - FRAME_EDGE - HELD_INSET - heldWidth, span - FRAME_EDGE)
  // Cut at the frame's edge: above it a piece would lie over the frame itself.
  const clipPath = `inset(${FRAME_EDGE}px 0 0 0)`

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-30"
      style={{ height: FRAME_REACH + CARD_RADIUS }}
    >
      {/* The frame's edge above the card, which moves the window. */}
      <div
        className="app-draggable pointer-events-auto absolute inset-x-0 top-0"
        style={{ height: FRAME_EDGE }}
      />
      {left && (
        <svg className="absolute inset-0 size-full" style={{ clipPath }} aria-hidden>
          <path d={left} className="app-draggable pointer-events-auto fill-app" />
        </svg>
      )}
      {right && (
        <svg
          className="absolute top-0 right-0 h-full"
          style={{ width: span, clipPath }}
          aria-hidden
        >
          <path d={right} className="app-draggable pointer-events-auto fill-app" />
        </svg>
      )}
      <div
        ref={heldRef}
        className="app-draggable pointer-events-auto absolute top-0 flex items-center gap-0.5"
        style={{ right: FRAME_EDGE + HELD_INSET, height: FRAME_REACH }}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * Where the reader is, as one path from the application to the place: the
 * mark and the application's name, then the steps the page gives. The mark
 * opens the application's menu, which holds what belongs to the application
 * rather than to the project: the TERRA account and Settings, as in TERRA.
 */
function WindowPath({ steps }: { steps: ReactNode[] }) {
  const [open, setOpen] = useState(false)
  const account = useAccount()
  const nav = useNavigation()
  const go = (then: () => void) => () => {
    setOpen(false)
    then()
  }
  const signOut = () => {
    setOpen(false)
    void api
      .signOut()
      .then(() => account.setUser(null))
      .catch(() => account.refresh())
  }
  return (
    <nav
      aria-label="Where you are"
      className="flex h-full min-w-0 items-center gap-0.5"
    >
      <MenuPopover
        open={open}
        onOpenChange={setOpen}
        align="end"
        widthRem={13}
        trigger={(p) => (
          <button
            ref={p.ref}
            type="button"
            onClick={p.onClick}
            aria-expanded={p["aria-expanded"]}
            aria-haspopup={p["aria-haspopup"]}
            aria-label="TERRA Ground Truth"
            title="TERRA Ground Truth"
            className={cn(
              "app-no-drag flex h-7 shrink-0 items-center gap-1.5 rounded-sm pr-1.5 pl-0.5 transition-colors hover:bg-hover",
              p["aria-expanded"] && "bg-hover"
            )}
          >
            {/*
              The application's mark: a pickup in a mud trap before the forest, in
              TERRA EO's triangle patch. 96 px, three times the 28 px it is drawn
              at, so it stays sharp on a Retina screen.
            */}
            <img
              src="/app-mark.png"
              alt=""
              draggable={false}
              className="size-7 shrink-0 object-contain"
            />
            <span className="font-display text-heading font-semibold tracking-[0.14em] whitespace-nowrap">
              TERRA <span className="text-muted-foreground">Ground Truth</span>
            </span>
          </button>
        )}
      >
        <MenuGroup label="TERRA account">
          {account.user ? (
            <>
              <MenuItem
                icon={User}
                label={account.user.display_name}
                note={account.user.email}
                title="Open the profile"
                onSelect={go(() => nav.goSettings("profile"))}
              />
              <MenuItem icon={LineSignOut} label="Sign out" onSelect={signOut} />
            </>
          ) : account.problem ? (
            <MenuNote>{account.problem}</MenuNote>
          ) : (
            <MenuItem
              icon={LineSignIn}
              label="Sign in or register…"
              onSelect={go(() => nav.goSettings("profile"))}
            />
          )}
        </MenuGroup>
        <MenuRule />
        <MenuItem
          icon={LineSettings}
          label="Settings…"
          title="The profile and the TERRA account"
          onSelect={go(() => nav.goSettings())}
        />
      </MenuPopover>
      {steps.map((step, i) => (
        <Fragment key={i}>
          <CaretRight className="size-3 shrink-0 text-muted-foreground" />
          {step}
        </Fragment>
      ))}
    </nav>
  )
}

const STEP =
  "app-no-drag flex h-6 min-w-0 items-center gap-1.5 rounded-sm px-1.5 text-heading"

/**
 * A step of the path that opens its own menu, as TERRA's steps do. It carries
 * no caret: each opens its menu when pressed, and the row reads as a path to
 * the place rather than as more controls. The place, the last step, is drawn
 * in the text colour and gives way last; the steps before it are muted.
 */
export function PathCrumb({
  label,
  note,
  title,
  current = false,
  widthRem = 18,
  children,
}: {
  label: string
  /** A figure beside the name, such as a layer's count of records. */
  note?: string
  title: string
  current?: boolean
  widthRem?: number
  /** The menu's rows, given the way to close it. */
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <MenuPopover
      open={open}
      onOpenChange={setOpen}
      widthRem={widthRem}
      trigger={(p) => (
        <button
          ref={p.ref}
          type="button"
          onClick={p.onClick}
          aria-expanded={p["aria-expanded"]}
          aria-haspopup={p["aria-haspopup"]}
          title={title}
          className={cn(
            STEP,
            "transition-colors hover:bg-hover hover:text-foreground",
            current
              ? "max-w-[20rem] text-foreground"
              : "max-w-[12rem] shrink-0 text-muted-foreground",
            p["aria-expanded"] && "bg-hover"
          )}
        >
          <span className="min-w-0 truncate">{label}</span>
          {note && (
            <span className="telemetry shrink-0 text-label text-muted-foreground">
              {note}
            </span>
          )}
        </button>
      )}
    >
      {children(() => setOpen(false))}
    </MenuPopover>
  )
}

/** A step of the path that names a place and opens nothing. */
export function PathPlace({
  current = false,
  title,
  children,
}: {
  current?: boolean
  title?: string
  children: ReactNode
}) {
  return (
    <span
      title={title}
      className={cn(
        STEP,
        current ? "max-w-[20rem] text-foreground" : "shrink-0 text-muted-foreground"
      )}
    >
      <span className="min-w-0 truncate">{children}</span>
    </span>
  )
}

/**
 * The project's step: the recent projects, and closing this one, which goes to
 * the start screen, where every project is listed and a new one is made.
 */
/** One of the project's actions, in its menu in the path. */
export interface ProjectAction {
  icon: Icon
  label: string
  /** The tooltip, where it has to say more than the label. */
  title?: string
  disabled?: boolean
  onSelect: () => void
}

export function ProjectCrumb({
  name,
  dir,
  actions = [],
  onOpen,
  onClose,
}: {
  name: string
  dir: string
  /**
   * What can be done with the project, listed under its name. As in TERRA,
   * the rail holds only where a reader can go; what is done where they are is
   * on that place, and the project's place in the path is its name.
   */
  actions?: ProjectAction[]
  onOpen: (dir: string) => void
  onClose: () => void
}) {
  const [recent, setRecent] = useState<RecentProject[]>([])
  useEffect(() => {
    void api.recentProjects().then(setRecent)
  }, [dir])
  const others = recent.filter((r) => r.dir !== dir && r.exists)
  return (
    <PathCrumb
      label={name}
      title={`${dir}\nThe project's actions, other projects, or close this one`}
    >
      {(close) => (
        <>
          <MenuItem label={name} title={dir} checked onSelect={close} />
          {actions.length > 0 && (
            <>
              <MenuRule />
              <MenuGroup label="Project">
                {actions.map((a) => (
                  <MenuItem
                    key={a.label}
                    icon={a.icon}
                    label={a.label}
                    title={a.title}
                    disabled={a.disabled}
                    onSelect={() => {
                      close()
                      a.onSelect()
                    }}
                  />
                ))}
              </MenuGroup>
            </>
          )}
          {others.length > 0 && (
            <>
              <MenuRule />
              <MenuGroup label="Recent projects">
                {others.map((r) => (
                  <MenuItem
                    key={r.dir}
                    label={r.name}
                    title={r.dir}
                    onSelect={() => {
                      close()
                      onOpen(r.dir)
                    }}
                  />
                ))}
              </MenuGroup>
            </>
          )}
          <MenuRule />
          <MenuItem
            label="Close project"
            title="Go to the start screen, where every project is listed and a new one is made"
            onSelect={() => {
              close()
              onClose()
            }}
          />
        </>
      )}
    </PathCrumb>
  )
}
