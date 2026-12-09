import { useCallback, useEffect, useRef, useState } from "react"
import { api, errorText } from "@/lib/api"
import { formatTime, initials } from "@/lib/format"
import { usePersisted } from "@/lib/persist"
import { SCENES, type Scene } from "@/lib/orbitScenes"
import {
  BADGE_FIT,
  COVER_FIT,
  PHOTO_FIT,
  readPicture,
  type PictureFit,
} from "@/lib/pictureFile"
import type { AccountPicture, AccountProfile } from "@/lib/types"
import { useAccount } from "@/components/AccountProvider"
import { ActivityGrid } from "@/components/ActivityGrid"
import {
  Camera,
  CircleNotch,
  ImageSquare,
  LineDelete,
  LineFolderOpen,
  LineSave,
  LineSignOut,
  Plus,
  UploadSimple,
  User,
  X,
} from "@/components/icons"
import { MenuGroup, MenuItem, MenuPopover } from "@/components/Menu"
import { SettingGroup, SettingRow } from "@/components/SettingGroup"
import {
  BannerFigure,
  PHOTO_CHIP,
  SceneCredit,
  TabbedBanner,
} from "@/components/TabbedBanner"
import { Button, cn, ErrorLine, inputClass } from "@/components/ui"

/** The cover before one is chosen: the Cerrado, which the list shows last, as in TERRA. */
const DEFAULT_COVER = SCENES.length - 1

/** The cover choice that picks the account's own picture over the scenes. */
const UPLOADED_COVER = "upload"

/** A cover: one of the scenes, or the picture the account uploaded. */
type Cover = { scene: Scene } | { uri: string }

const FITS: Record<AccountPicture, PictureFit> = {
  photo: PHOTO_FIT,
  cover: COVER_FIT,
  badge: BADGE_FIT,
}

/** How many of the account's projects the profile lists. */
const RECENT = 5

/*
  WHO IS SIGNED IN, SET ON THE GROUND THEY READ, as TERRA's profile
  (components/shell/ProfileSection.tsx there) sets it: a banner on one of the
  scenes of lib/orbitScenes.ts, or on a picture of the account's own, with the
  photo and the name on the page's ground where it rises into the banner
  (TabbedBanner). Each picture is changed where it is seen: pressing the photo
  or the badge picks a new one, a cross at its corner takes it away, and the
  cover's menu on the banner uploads and removes the account's own. The cover
  chosen is kept per account on this machine.

  Under it, what the account is and holds here: the identity, the year's saves
  and the latest projects, each in a card.
*/
export function ProfileSection({
  onOpenProject,
}: {
  onOpenProject: (dir: string) => void
}) {
  const { user, setUser } = useAccount()
  const [profile, setProfile] = useState<AccountProfile | null>(null)
  const [profileError, setProfileError] = useState("")
  const [name, setName] = useState("")
  /** What is being saved: the name, one of the pictures, or the sign-out. */
  const [working, setWorking] = useState<
    AccountPicture | "name" | "sign-out" | "earthdata" | null
  >(null)
  const [error, setError] = useState("")
  const [earthdataToken, setEarthdataToken] = useState("")
  const [earthdataConfigured, setEarthdataConfigured] = useState(false)
  const [earthdataLoading, setEarthdataLoading] = useState(true)
  const [earthdataStatusError, setEarthdataStatusError] = useState("")
  const [earthdataReplacing, setEarthdataReplacing] = useState(false)
  const [coverChoice, setCoverChoice] = usePersisted(
    `profile-cover:${user?.id ?? ""}`,
    ""
  )
  const photoInput = useRef<HTMLInputElement>(null)
  const coverInput = useRef<HTMLInputElement>(null)
  const badgeInput = useRef<HTMLInputElement>(null)

  /*
    The stored name seeds the field, and replaces what is in it only when the
    stored name itself changes, so uploading a photo mid-edit does not revert
    a half-typed name.
  */
  const storedName = user?.display_name ?? ""
  useEffect(() => setName(storedName), [storedName])

  const userID = user?.id
  const checkEarthdataToken = useCallback(async () => {
    setEarthdataLoading(true)
    setEarthdataStatusError("")
    try {
      setEarthdataConfigured(await api.earthdataTokenConfigured())
    } catch (e) {
      setEarthdataStatusError(errorText(e))
    } finally {
      setEarthdataLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!userID) return
    let alive = true
    api
      .accountProfile()
      .then((p) => {
        if (alive) setProfile(p)
      })
      .catch((e: unknown) => {
        if (alive) setProfileError(errorText(e))
      })
    return () => {
      alive = false
    }
  }, [userID])

  useEffect(() => {
    if (!userID) return
    let alive = true
    setEarthdataLoading(true)
    setEarthdataStatusError("")
    api
      .earthdataTokenConfigured()
      .then((configured) => {
        if (alive) setEarthdataConfigured(configured)
      })
      .catch((e: unknown) => {
        if (alive) setEarthdataStatusError(errorText(e))
      })
      .finally(() => {
        if (alive) setEarthdataLoading(false)
      })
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

  const pick = (which: AccountPicture, input: HTMLInputElement | null) => {
    const file = input?.files?.[0]
    if (input) input.value = ""
    if (!file) return
    void act(which, async () => {
      setUser(await api.setAccountPicture(which, await readPicture(file, FITS[which])))
      if (which === "cover") setCoverChoice(UPLOADED_COVER)
    })
  }

  const remove = (which: AccountPicture) =>
    void act(which, async () => setUser(await api.clearAccountPicture(which)))

  const saveName = () =>
    void act("name", async () => setUser(await api.setAccountName(name.trim())))

  const saveEarthdataToken = () =>
    void act("earthdata", async () => {
      await api.setEarthdataToken(earthdataToken)
      setEarthdataToken("")
      setEarthdataConfigured(true)
      setEarthdataReplacing(false)
      setEarthdataStatusError("")
    })

  const removeEarthdataToken = () =>
    void act("earthdata", async () => {
      await api.clearEarthdataToken()
      setEarthdataToken("")
      setEarthdataConfigured(false)
      setEarthdataReplacing(false)
      setEarthdataStatusError("")
    })

  const signOut = () =>
    void act("sign-out", async () => {
      await api.signOut()
      setUser(null)
    })

  const covers: Cover[] = [
    ...(user.cover_uri ? [{ uri: user.cover_uri }] : []),
    ...SCENES.map((scene) => ({ scene })),
  ]
  const coverIndex = covers.findIndex((c) =>
    "uri" in c ? coverChoice === UPLOADED_COVER : c.scene.path === coverChoice
  )
  const cover: Cover =
    coverIndex >= 0 ? covers[coverIndex] : { scene: SCENES[DEFAULT_COVER] }

  const counts: Record<string, number> = {}
  for (const d of profile?.days ?? []) counts[d.day] = d.count
  const created = new Date(user.created_at)
  const since = Number.isNaN(created.getTime())
    ? null
    : created.toLocaleDateString("en-GB", { month: "short", year: "numeric" })
  const recent = profile?.projects.slice(0, RECENT) ?? []

  return (
    <>
      <input
        ref={photoInput}
        type="file"
        accept={PHOTO_FIT.accept.join(",")}
        className="hidden"
        onChange={(e) => pick("photo", e.currentTarget)}
      />
      <input
        ref={coverInput}
        type="file"
        accept={COVER_FIT.accept.join(",")}
        className="hidden"
        onChange={(e) => pick("cover", e.currentTarget)}
      />
      <input
        ref={badgeInput}
        type="file"
        accept={BADGE_FIT.accept.join(",")}
        className="hidden"
        onChange={(e) => pick("badge", e.currentTarget)}
      />
      <section aria-labelledby="profile-name">
        <TabbedBanner
          className="group/banner"
          held={
            <div className="flex items-end gap-4">
              <div className="group/photo relative shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => photoInput.current?.click()}
                  title={`Change the photo: ${PHOTO_FIT.acceptLabel}. It is also shown at the foot of the rail, here and in TERRA Earth Observation`}
                  aria-label="Change the photo"
                  className="group relative block size-18 overflow-hidden rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Portrait uri={user.avatar_uri} name={user.display_name} />
                  <span className="absolute inset-0 grid place-items-center bg-[rgb(4_6_11/0.55)] text-[rgb(236_232_223)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    {working === "photo" ? (
                      <CircleNotch className="size-5 animate-spin" />
                    ) : (
                      <Camera className="size-5" />
                    )}
                  </span>
                </button>
                {user.avatar_uri && (
                  <RemoveCross
                    label="Remove the photo"
                    busy={busy}
                    reveal="group-hover/photo:opacity-100"
                    onRemove={() => remove("photo")}
                  />
                )}
              </div>
              <div className="min-w-0 pb-0.5">
                {user.badge_uri ? (
                  <div className="group/badge relative mb-1.5 w-fit">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => badgeInput.current?.click()}
                      title={`Change the badge of your institution: ${BADGE_FIT.acceptLabel}, drawn on a light plate`}
                      aria-label="Change the badge of your institution"
                      className="group relative block overflow-hidden rounded-sm bg-white px-2 py-1 ring-1 ring-border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <img
                        src={user.badge_uri}
                        alt="Badge of your institution"
                        draggable={false}
                        className="h-8 w-auto max-w-[14rem] object-contain"
                      />
                      <span className="absolute inset-0 grid place-items-center bg-[rgb(4_6_11/0.55)] text-[rgb(236_232_223)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                        {working === "badge" ? (
                          <CircleNotch className="size-4 animate-spin" />
                        ) : (
                          <UploadSimple className="size-4" />
                        )}
                      </span>
                    </button>
                    <RemoveCross
                      label="Remove the badge"
                      busy={busy}
                      reveal="group-hover/badge:opacity-100"
                      onRemove={() => remove("badge")}
                    />
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <p className="eyebrow">Profile</p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => badgeInput.current?.click()}
                      title={`Set the logo of your university, laboratory or company above your name: ${BADGE_FIT.acceptLabel}`}
                      className="inline-flex items-center gap-1 rounded-sm text-meta text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {working === "badge" ? (
                        <CircleNotch className="size-3 animate-spin" />
                      ) : (
                        <Plus className="size-3" />
                      )}
                      Institution badge
                    </button>
                  </div>
                )}
                <h2
                  id="profile-name"
                  className="mt-1 max-w-[30rem] truncate font-display text-hero font-semibold text-foreground"
                >
                  {user.display_name}
                </h2>
                <p className="mt-0.5 truncate text-label text-muted-foreground">
                  {user.email}
                </p>
              </div>
            </div>
          }
        >
          {"uri" in cover ? (
            <img
              src={cover.uri}
              alt=""
              draggable={false}
              decoding="async"
              className="absolute inset-0 size-full object-cover"
            />
          ) : (
            <>
              <img
                key={cover.scene.path}
                src={cover.scene.path}
                alt=""
                draggable={false}
                decoding="async"
                className="absolute inset-0 size-full object-cover"
                style={{ objectPosition: cover.scene.focus }}
              />
              <div className="absolute top-3 right-3 left-3 flex justify-end">
                <SceneCredit scene={cover.scene} />
              </div>
            </>
          )}
          <div className="absolute right-3 bottom-3">
            <CoverMenu
              own={Boolean(user.cover_uri)}
              current={"uri" in cover ? UPLOADED_COVER : cover.scene.path}
              busy={busy}
              uploading={working === "cover"}
              onChoose={setCoverChoice}
              onUpload={() => coverInput.current?.click()}
              onRemove={() => remove("cover")}
            />
          </div>
        </TabbedBanner>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
          <p className="max-w-[26rem] text-read text-muted-foreground">
            An account on this computer, shared with TERRA Earth Observation. Each
            answer and frame saved while it is signed in records it beside the
            annotator&apos;s name; nothing of it is sent to a server.
          </p>
          <div className="flex items-end gap-8">
            <dl className="flex gap-8">
              <BannerFigure
                label="Projects"
                value={profile ? profile.projects.length : "…"}
              />
              {since && <BannerFigure label="Since" value={since} />}
            </dl>
            {/* Sign out belongs to the account it ends, beside the name. */}
            <Button
              tone="ghost"
              disabled={busy}
              onClick={signOut}
              title="Signs out here and in TERRA Earth Observation; the projects stay where they are"
            >
              <LineSignOut className="size-3.5" />
              Sign out
            </Button>
          </div>
        </div>
      </section>

      {error && (
        <div className="mt-4">
          <ErrorLine text={error} onDismiss={() => setError("")} />
        </div>
      )}

      <div className="mt-10">
        <SettingGroup title="Identity">
          <SettingRow
            title="Display name"
            description="The name at the foot of the rail, in both applications, and the annotator's name offered for a new project."
          >
            <form
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim() && name.trim() !== storedName) saveName()
              }}
            >
              <input
                aria-label="Display name"
                className={cn(inputClass, "w-56")}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Button
                type="submit"
                tone="primary"
                disabled={busy || !name.trim() || name.trim() === storedName}
              >
                <LineSave className="size-3.5" />
                Save
              </Button>
            </form>
          </SettingRow>
          <SettingRow
            title="Email"
            description="What the account is known by on this computer. It cannot be changed."
          >
            <span className="telemetry text-label text-foreground">{user.email}</span>
          </SettingRow>
        </SettingGroup>

        <SettingGroup
          title="Climate and environment"
          description="Credentials are stored in this computer's system credential store, not in the account file or project."
        >
          <SettingRow
            title="NASA Earthdata token"
            description="Used for NASA GPM IMERG precipitation data. Tokens expire after 60 days."
            stacked
          >
            {earthdataLoading ? (
              <p className="text-label text-muted-foreground" aria-live="polite">
                Checking the system credential store…
              </p>
            ) : (
              <div className="space-y-3">
                {earthdataStatusError && (
                  <div className="flex flex-wrap items-center gap-2">
                    <p role="alert" className="text-label text-destructive-quiet">
                      Token status could not be checked: {earthdataStatusError}
                    </p>
                    <Button
                      size="dense"
                      disabled={busy}
                      onClick={() => void checkEarthdataToken()}
                    >
                      Try again
                    </Button>
                  </div>
                )}
                {earthdataConfigured && !earthdataReplacing && !earthdataStatusError ? (
                  <div className="space-y-3">
                    <p className="text-label text-foreground" aria-live="polite">
                      Token saved for this profile on this computer. You do not need to
                      enter it again when you reopen the app; its value is never shown.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="dense"
                        disabled={busy}
                        onClick={() => {
                          setEarthdataToken("")
                          setEarthdataReplacing(true)
                        }}
                      >
                        Replace token
                      </Button>
                      <Button
                        size="dense"
                        tone="ghost"
                        disabled={busy}
                        onClick={removeEarthdataToken}
                      >
                        Remove
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <form
                      className="flex flex-wrap items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (earthdataToken.trim() && !busy) saveEarthdataToken()
                      }}
                    >
                      <input
                        aria-label="NASA Earthdata token"
                        className={cn(inputClass, "w-80 max-w-full")}
                        type="password"
                        autoComplete="new-password"
                        spellCheck={false}
                        value={earthdataToken}
                        onChange={(e) => setEarthdataToken(e.target.value)}
                        placeholder={
                          earthdataConfigured
                            ? "Paste replacement token"
                            : "Paste user token"
                        }
                        disabled={busy}
                      />
                      <Button
                        type="submit"
                        tone="primary"
                        disabled={busy || !earthdataToken.trim()}
                      >
                        <LineSave className="size-3.5" />
                        {earthdataConfigured ? "Save replacement" : "Save token"}
                      </Button>
                      {earthdataReplacing && (
                        <Button
                          type="button"
                          tone="ghost"
                          disabled={busy}
                          onClick={() => {
                            setEarthdataToken("")
                            setEarthdataReplacing(false)
                          }}
                        >
                          Cancel
                        </Button>
                      )}
                    </form>
                    <p className="text-label text-muted-foreground">
                      {earthdataStatusError
                        ? "Enter a token to save or replace the credential."
                        : earthdataConfigured
                          ? "Save a replacement only if your current token expired or NASA rejected it."
                          : "No token is saved for this profile. Open-Meteo data can still be retrieved without it."}
                    </p>
                  </>
                )}
              </div>
            )}
          </SettingRow>
        </SettingGroup>

        <SettingGroup
          title="Activity"
          description="Answers and frames saved per day over the last year, while this account was signed in. A save that changed nothing is not counted."
        >
          <div className="overflow-x-auto px-5 py-4">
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
          {profile?.unread.map((u) => (
            <SettingRow
              key={u.dir}
              title={`Not counted: ${u.name || u.dir}`}
              description={
                <span className="block truncate text-destructive-quiet" title={u.dir}>
                  {u.reason}
                </span>
              }
            />
          ))}
        </SettingGroup>

        <SettingGroup
          title="Recent projects"
          description="The latest few opened or created under this account on this computer. Every one is under Projects in the rail."
        >
          {profile && recent.length === 0 ? (
            <SettingRow
              title="No project yet"
              description="A project opened or created while this account is signed in is listed here."
            />
          ) : (
            recent.map((p) => (
              <SettingRow
                key={p.dir}
                title={p.name}
                description={
                  <span className="telemetry block truncate" title={p.dir}>
                    {p.exists
                      ? `opened ${formatTime(p.opened_at)} · ${p.dir}`
                      : "folder not found"}
                  </span>
                }
              >
                <Button
                  disabled={!p.exists || busy}
                  onClick={() => onOpenProject(p.dir)}
                >
                  <LineFolderOpen className="size-3.5" />
                  Open
                </Button>
              </SettingRow>
            ))
          )}
        </SettingGroup>
      </div>
    </>
  )
}

/** A chip over the banner's picture, at its foot. */
const COVER_CHIP =
  "flex items-center gap-1.5 px-3 py-1 text-label transition-[background-color,opacity] hover:bg-[rgb(4_6_11/0.8)] focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"

/**
 * The banner's one control: the cover, chosen from the account's own picture
 * and the scenes, with the upload and the removal of its own beside them.
 * Hidden until the pointer is over the banner, so the picture is whole the
 * rest of the time; shown as well while it has the keyboard's focus, while its
 * menu is open, and while a cover is being uploaded.
 */
function CoverMenu({
  own,
  current,
  busy,
  uploading,
  onChoose,
  onUpload,
  onRemove,
}: {
  /** The account has a picture of its own. */
  own: boolean
  /** UPLOADED_COVER, or the path of the scene shown. */
  current: string
  busy: boolean
  uploading: boolean
  onChoose: (choice: string) => void
  onUpload: () => void
  onRemove: () => void
}) {
  const [open, setOpen] = useState(false)
  const close = (then: () => void) => () => {
    setOpen(false)
    then()
  }
  return (
    <MenuPopover
      open={open}
      onOpenChange={setOpen}
      align="end"
      widthRem={17}
      trigger={(t) => (
        <button
          type="button"
          ref={t.ref}
          onClick={t.onClick}
          aria-expanded={t["aria-expanded"]}
          aria-haspopup={t["aria-haspopup"]}
          disabled={busy && !uploading}
          className={cn(
            PHOTO_CHIP,
            COVER_CHIP,
            "opacity-0 group-hover/banner:opacity-100 focus-visible:opacity-100",
            (open || uploading) && "opacity-100"
          )}
        >
          {uploading ? (
            <CircleNotch className="size-3.5 animate-spin" />
          ) : (
            <ImageSquare className="size-3.5" />
          )}
          Change cover
        </button>
      )}
    >
      <MenuGroup label="Cover">
        {own && (
          <MenuItem
            label="Your picture"
            checked={current === UPLOADED_COVER}
            onSelect={close(() => onChoose(UPLOADED_COVER))}
          />
        )}
        {SCENES.map((scene) => (
          <MenuItem
            key={scene.path}
            label={scene.place}
            checked={current === scene.path}
            onSelect={close(() => onChoose(scene.path))}
          />
        ))}
      </MenuGroup>
      <div className="my-1 border-t border-[rgb(var(--p-line)/0.22)]" />
      <MenuItem
        icon={UploadSimple}
        label={own ? "Replace your picture…" : "Upload a picture…"}
        title={`${COVER_FIT.acceptLabel}; a larger one is fitted to ${COVER_FIT.box.width} by ${COVER_FIT.box.height} px`}
        disabled={busy}
        onSelect={close(onUpload)}
      />
      {own && (
        <MenuItem
          icon={LineDelete}
          label="Remove your picture"
          disabled={busy}
          onSelect={close(onRemove)}
        />
      )}
    </MenuPopover>
  )
}

/** The cross at a picture's top right corner that takes the picture away. */
function RemoveCross({
  label,
  busy,
  reveal,
  onRemove,
}: {
  label: string
  busy: boolean
  /** The group-hover class that shows it, for Tailwind to see written out. */
  reveal: string
  onRemove: () => void
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onRemove}
      title={label}
      aria-label={label}
      className={cn(
        "absolute -top-2 -right-2 grid size-5 place-items-center rounded-full border border-[rgb(var(--p-line)/0.6)] bg-[rgb(var(--p-ink))] text-muted-foreground opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none",
        reveal
      )}
    >
      <X className="size-3" />
    </button>
  )
}

/** The photo, or the initials on a raised ground when there is none. */
function Portrait({ uri, name }: { uri?: string; name: string }) {
  if (uri) return <img src={uri} alt="" className="size-full object-cover" />
  return (
    <span className="grid size-full place-items-center bg-[rgb(var(--p-surface-raised))] font-display text-display font-semibold text-foreground">
      {initials(name) || <User className="size-7 text-muted-foreground" />}
    </span>
  )
}
