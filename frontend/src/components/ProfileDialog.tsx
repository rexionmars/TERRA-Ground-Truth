import { useEffect, useRef, useState, type ReactNode } from "react"
import { api, errorText } from "@/lib/api"
import { formatTime } from "@/lib/format"
import {
  BADGE_FIT,
  COVER_FIT,
  PHOTO_FIT,
  readPicture,
  type PictureFit,
} from "@/lib/pictureFile"
import type { AccountPicture, AccountProfile, RecentProject } from "@/lib/types"
import { useAccount } from "@/components/AccountProvider"
import { ActivityGrid } from "@/components/ActivityGrid"
import { Plus, X } from "@/components/icons"
import { Button, cn, Dialog, ErrorLine, IconButton, inputClass } from "@/components/ui"

/* TERRA's settings card, as the start screen draws it. */
const CARD =
  "divide-y divide-[rgb(var(--p-line)/0.3)] rounded-md border border-[rgb(var(--p-line)/0.45)] bg-panel"

const FITS: Record<AccountPicture, PictureFit> = {
  photo: PHOTO_FIT,
  cover: COVER_FIT,
  badge: BADGE_FIT,
}

/** How many of the account's projects the profile lists. */
const LISTED = 8

function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-2">
      <div>
        <h3 className="text-heading font-medium text-foreground">{title}</h3>
        {description && (
          <p className="text-label text-muted-foreground">{description}</p>
        )}
      </div>
      {children}
    </section>
  )
}

function Figure({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-meta text-muted-foreground">{label}</span>
      <span className="telemetry text-emphasis text-foreground">{value}</span>
    </div>
  )
}

/**
 * The signed-in account, as TERRA Earth Observation's profile shows it: the
 * cover, the photo and the badge, each changed where it is seen; the name; and
 * under them what the account holds here: its projects, and its answers and
 * frames per day over the last year, counted from those projects' history.
 */
export function ProfileDialog({
  onOpenProject,
}: {
  onOpenProject: (dir: string) => void
}) {
  const { user, show, setUser } = useAccount()
  const [profile, setProfile] = useState<AccountProfile | null>(null)
  const [profileError, setProfileError] = useState("")
  const [name, setName] = useState(user?.display_name ?? "")
  const [working, setWorking] = useState<AccountPicture | "name" | "sign-out" | null>(
    null
  )
  const [error, setError] = useState("")
  const inputs = {
    photo: useRef<HTMLInputElement>(null),
    cover: useRef<HTMLInputElement>(null),
    badge: useRef<HTMLInputElement>(null),
  }

  const storedName = user?.display_name ?? ""
  useEffect(() => setName(storedName), [storedName])

  const userID = user?.id
  useEffect(() => {
    if (!userID) return
    let alive = true
    api
      .accountProfile()
      .then((p) => alive && setProfile(p))
      .catch((e: unknown) => alive && setProfileError(errorText(e)))
    return () => {
      alive = false
    }
  }, [userID])

  if (!user) return null
  const busy = working !== null

  const act = async (what: NonNullable<typeof working>, f: () => Promise<void>) => {
    setError("")
    setWorking(what)
    try {
      await f()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setWorking(null)
    }
  }

  const pick = (which: AccountPicture, file: File | undefined) => {
    if (!file) return
    void act(which, async () => {
      setUser(await api.setAccountPicture(which, await readPicture(file, FITS[which])))
    })
    const input = inputs[which].current
    if (input) input.value = ""
  }

  const clear = (which: AccountPicture) =>
    void act(which, async () => setUser(await api.clearAccountPicture(which)))

  const signOut = () =>
    void act("sign-out", async () => {
      await api.signOut()
      setUser(null)
      show(null)
    })

  const counts: Record<string, number> = {}
  for (const d of profile?.days ?? []) counts[d.day] = d.count
  const projects: RecentProject[] = profile?.projects ?? []
  const since = new Date(user.created_at).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
  })

  return (
    <Dialog
      wide
      eyebrow="TERRA account"
      title="Profile"
      onClose={() => show(null)}
      footer={
        <>
          <Button tone="ghost" disabled={busy} onClick={signOut}>
            {working === "sign-out" ? "Signing out…" : "Sign out"}
          </Button>
          <div className="flex-1" />
          <Button onClick={() => show(null)}>Close</Button>
        </>
      }
    >
      {(["photo", "cover", "badge"] as const).map((which) => (
        <input
          key={which}
          ref={inputs[which]}
          type="file"
          hidden
          accept={FITS[which].accept.join(",")}
          onChange={(e) => pick(which, e.target.files?.[0])}
        />
      ))}

      <div className="flex flex-col gap-5">
        {/* The banner: the cover, or the panel's ground until one is chosen. */}
        <div className="group relative -mx-4 -mt-4 h-40 overflow-hidden bg-[rgb(var(--p-line)/0.25)]">
          {user.cover_uri && (
            <img
              src={user.cover_uri}
              alt=""
              className="size-full object-cover"
              draggable={false}
            />
          )}
          <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <Button
              size="dense"
              disabled={busy}
              title={`${COVER_FIT.acceptLabel}; a larger one is fitted to ${COVER_FIT.box.width} by ${COVER_FIT.box.height} px`}
              onClick={() => inputs.cover.current?.click()}
            >
              {working === "cover"
                ? "…"
                : user.cover_uri
                  ? "Replace the cover…"
                  : "Choose a cover…"}
            </Button>
            {user.cover_uri && (
              <Button size="dense" disabled={busy} onClick={() => clear("cover")}>
                Remove the cover
              </Button>
            )}
          </div>
        </div>

        <div className="-mt-14 flex items-end gap-4">
          <div className="group relative shrink-0">
            <button
              type="button"
              disabled={busy}
              onClick={() => inputs.photo.current?.click()}
              title={`Change the photo: ${PHOTO_FIT.acceptLabel}`}
              aria-label="Change the photo"
              className="flex size-24 items-center justify-center overflow-hidden rounded-full border-4 border-panel bg-control text-hero text-muted-foreground"
            >
              {user.avatar_uri ? (
                <img
                  src={user.avatar_uri}
                  alt=""
                  className="size-full object-cover"
                  draggable={false}
                />
              ) : (
                <span aria-hidden>{user.display_name.slice(0, 1).toUpperCase()}</span>
              )}
            </button>
            {user.avatar_uri && (
              <IconButton
                label="Remove the photo"
                disabled={busy}
                onClick={() => clear("photo")}
                className="absolute top-0 right-0 bg-panel opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
              >
                <X className="size-3" />
              </IconButton>
            )}
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <div className="group relative mb-1 flex h-8 items-center gap-1">
              {user.badge_uri ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => inputs.badge.current?.click()}
                    title={`Change the badge of your institution: ${BADGE_FIT.acceptLabel}`}
                    className="h-8 rounded-sm bg-white px-1.5 py-1"
                  >
                    <img
                      src={user.badge_uri}
                      alt="Your institution's badge"
                      className="h-full w-auto"
                      draggable={false}
                    />
                  </button>
                  <IconButton
                    label="Remove the badge"
                    disabled={busy}
                    onClick={() => clear("badge")}
                    className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <X className="size-3" />
                  </IconButton>
                </>
              ) : (
                <Button
                  size="dense"
                  tone="ghost"
                  disabled={busy}
                  title={`Set the logo of your university, laboratory or company above your name: ${BADGE_FIT.acceptLabel}`}
                  onClick={() => inputs.badge.current?.click()}
                >
                  <Plus className="size-3" /> Badge of your institution
                </Button>
              )}
            </div>
            <h2 className="truncate font-display text-hero font-semibold tracking-wide">
              {user.display_name}
            </h2>
            <p className="telemetry truncate text-label text-muted-foreground">
              {user.email}
            </p>
          </div>
          <div className="flex shrink-0 gap-6 pb-1">
            <Figure label="Projects" value={profile ? projects.length : "…"} />
            <Figure label="Since" value={since} />
          </div>
        </div>

        <p className="text-label text-muted-foreground">
          An account on this computer, shared with TERRA Earth Observation. Each answer
          and frame saved while it is signed in records it beside the annotator&apos;s
          name, and the projects opened under it are listed here and on the start
          screen.
        </p>

        <ErrorLine text={error} onDismiss={() => setError("")} />

        <Section title="Identity">
          <div className={CARD}>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
              <div className="min-w-0 flex-1 basis-48">
                <p className="text-read font-medium text-foreground">Display name</p>
                <p className="mt-0.5 text-label text-muted-foreground">
                  Shown in both applications, and offered as the annotator&apos;s name
                  of a new project.
                </p>
              </div>
              <div className="flex min-w-0 basis-56 gap-2">
                <input
                  className={inputClass}
                  aria-label="Display name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && name.trim() && name.trim() !== storedName)
                      void act("name", async () =>
                        setUser(await api.setAccountName(name.trim()))
                      )
                  }}
                />
                <Button
                  disabled={busy || !name.trim() || name.trim() === storedName}
                  onClick={() =>
                    void act("name", async () =>
                      setUser(await api.setAccountName(name.trim()))
                    )
                  }
                >
                  {working === "name" ? "…" : "Save"}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
              <p className="text-read font-medium text-foreground">Email</p>
              <p className="telemetry text-label text-muted-foreground">{user.email}</p>
            </div>
          </div>
        </Section>

        <Section
          title="Activity"
          description="Answers and frames saved per day over the last year, while this account was signed in. A save that changed nothing is not counted."
        >
          <div className={cn(CARD, "px-5 py-4")}>
            {profileError ? (
              <p className="text-body text-destructive-quiet">
                The activity could not be read: {profileError}
              </p>
            ) : profile ? (
              <ActivityGrid counts={counts} since={profile.since} />
            ) : (
              <p className="text-label text-muted-foreground">Reading the projects…</p>
            )}
          </div>
          {profile && profile.unread.length > 0 && (
            <div className={cn(CARD, "px-5 py-3")}>
              <p className="mb-1 text-label text-destructive-quiet">
                Not counted, so the year above is missing their saves:
              </p>
              <ul className="flex flex-col gap-1">
                {profile.unread.map((u) => (
                  <li
                    key={u.dir}
                    className="text-meta text-muted-foreground"
                    title={u.dir}
                  >
                    <span className="text-foreground">{u.name || u.dir}</span>:{" "}
                    {u.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        <Section
          title="Projects"
          description="Opened or created under this account on this computer, most recent first."
        >
          <div className={CARD}>
            {profile && projects.length === 0 && (
              <p className="px-5 py-4 text-label text-muted-foreground">
                No project yet. A project opened or created while this account is signed
                in is listed here.
              </p>
            )}
            {projects.slice(0, LISTED).map((p) => (
              <button
                key={p.dir}
                type="button"
                disabled={!p.exists || busy}
                onClick={() => {
                  show(null)
                  onOpenProject(p.dir)
                }}
                title={p.dir}
                className="flex w-full flex-col items-start gap-0.5 px-5 py-3 text-left transition-colors first:rounded-t-md last:rounded-b-md hover:bg-hover disabled:opacity-60 disabled:hover:bg-transparent"
              >
                <span className="text-read font-medium text-foreground">{p.name}</span>
                <span className="telemetry w-full truncate text-meta text-muted-foreground">
                  {p.dir}
                </span>
                <span
                  className={cn(
                    "text-meta",
                    p.exists ? "text-muted-foreground" : "text-destructive-quiet"
                  )}
                >
                  {p.exists ? (
                    <>
                      opened{" "}
                      <span className="telemetry">{formatTime(p.opened_at)}</span>
                    </>
                  ) : (
                    "folder not found"
                  )}
                </span>
              </button>
            ))}
          </div>
        </Section>
      </div>
    </Dialog>
  )
}
