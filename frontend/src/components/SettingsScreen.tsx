import { useEffect, useRef, useState } from "react"
import { api, errorText } from "@/lib/api"
import { useAccount } from "@/components/AccountProvider"
import { User, type Icon } from "@/components/icons"
import { useNavigation, type SettingsPage } from "@/components/Navigation"
import { ProfileSection } from "@/components/ProfileSection"
import { Rail } from "@/components/Rail"
import { SETTING_CARD } from "@/components/SettingGroup"
import { Button, cn, ErrorLine, Field, inputClass } from "@/components/ui"
import { PathPlace, WindowFrame } from "@/components/WindowFrame"

const PAGES: readonly {
  id: SettingsPage
  label: string
  icon: Icon
}[] = [{ id: "profile", label: "Profile", icon: User }]

/**
 * Settings, as TERRA's: a place on the rail, a window of its own over the page
 * in the same frame, so the project's page stays as it was behind it. A column
 * of pages at the left and the page beside it, one at a time.
 */
export function SettingsScreen({
  onOpenProject,
}: {
  onOpenProject: (dir: string) => void
}) {
  const nav = useNavigation()
  const { user } = useAccount()
  const page = PAGES.find((p) => p.id === nav.settingsPage) ?? PAGES[0]
  // Back to the top when the page changes, so a page never opens halfway down.
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [page.id])

  return (
    <div className="fixed inset-0 z-40">
      <WindowFrame
        path={[
          <PathPlace key="settings">Settings</PathPlace>,
          <PathPlace key="page" current>
            {page.label}
          </PathPlace>,
        ]}
        rail={<Rail />}
      >
        {/* The column and the page reach the card's edges, as the start screen's scroll does. */}
        <div className="-mx-2 -mb-2 flex min-h-0 flex-1">
          <nav
            aria-label="Settings"
            className="flex w-60 shrink-0 flex-col overflow-y-auto border-r border-border px-3 py-5"
          >
            <p className="mb-1.5 px-2.5 text-meta text-muted-foreground">Account</p>
            {PAGES.map((p) => {
              const active = p.id === page.id
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => nav.goSettings(p.id)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-sm px-2.5 py-1.5 text-left text-read transition-colors focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none",
                    // A ground and not the accent, as the rail marks a place.
                    active
                      ? "bg-[rgb(var(--p-surface-raised))] text-foreground"
                      : "text-muted-foreground hover:bg-hover hover:text-foreground"
                  )}
                >
                  <p.icon className="size-4 shrink-0" />
                  {p.label}
                </button>
              )
            })}
            <div className={cn("mt-auto w-full p-2.5", SETTING_CARD)}>
              <div className="flex items-center gap-2">
                <img
                  src="/terra-open-initiative.png"
                  alt=""
                  className="w-12 shrink-0 rounded-sm"
                />
                <strong className="text-meta font-medium text-foreground">
                  TERRA Open Initiative
                </strong>
              </div>
              <p className="mt-2 text-left text-meta leading-4 text-muted-foreground">
                An independent, nongovernmental initiative dedicated to the development
                of scientific research and tools for Earth Observation and Remote
                Sensing.
              </p>
            </div>
          </nav>

          <div ref={scroller} className="panel-scroll min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-[56rem] px-8 pt-8 pb-16">
              {user ? (
                <ProfileSection key={user.id} onOpenProject={onOpenProject} />
              ) : (
                <SignInPage />
              )}
            </div>
          </div>
        </div>
      </WindowFrame>
    </div>
  )
}

/**
 * The profile with nobody signed in: signing in, or registering, with the
 * account TERRA's applications share. The same email and password open TERRA
 * Earth Observation, and signing in here signs in there.
 */
function SignInPage() {
  const { setUser, problem } = useAccount()
  const [mode, setMode] = useState<"sign-in" | "register">("sign-in")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const registering = mode === "register"
  const ready =
    email.trim() !== "" &&
    password !== "" &&
    (!registering || displayName.trim() !== "")

  const submit = async () => {
    setError("")
    setBusy(true)
    try {
      setUser(
        registering
          ? await api.register(email.trim(), password, displayName.trim())
          : await api.signIn(email.trim(), password)
      )
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 className="font-display text-display font-semibold text-foreground">
        {registering ? "Create an account" : "Sign in"}
      </h2>
      <p className="mt-1 max-w-prose text-read text-muted-foreground">
        One account for TERRA&apos;s applications on this computer: it opens TERRA Earth
        Observation too, and signing in or out in either signs in or out of both. It is
        optional; with nobody signed in, the application works as it always has. Nothing
        of it leaves the computer, and the password is kept as a hash.
      </p>
      {problem ? (
        <div className="mt-8">
          <ErrorLine text={`The account folder cannot be used: ${problem}`} />
        </div>
      ) : (
        <form
          className={cn(
            SETTING_CARD,
            "mt-8 flex max-w-[26rem] flex-col gap-3 px-5 py-5"
          )}
          onSubmit={(e) => {
            e.preventDefault()
            if (ready && !busy) void submit()
          }}
        >
          <div role="tablist" aria-label="Sign in or register" className="flex gap-1">
            {(
              [
                ["sign-in", "Sign in"],
                ["register", "Register"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => {
                  setError("")
                  setMode(m)
                }}
                className={cn(
                  "inline-flex h-7 items-center rounded-sm border px-2 text-label transition-colors",
                  mode === m
                    ? "border-primary/80 bg-accent-dim text-foreground"
                    : "border-line/40 bg-control text-muted-foreground hover:bg-hover hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {registering && (
            <Field label="Display name" hint="Offered as the annotator's name.">
              <input
                className={inputClass}
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </Field>
          )}
          <Field label="Email">
            <input
              className={inputClass}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field
            label="Password"
            hint={registering ? "At least 6 characters." : undefined}
          >
            <input
              className={inputClass}
              type="password"
              autoComplete={registering ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <ErrorLine text={error} onDismiss={() => setError("")} />
          <div className="flex justify-end">
            <Button
              type="submit"
              tone="primary"
              size="commit"
              disabled={busy || !ready}
            >
              {busy ? "…" : registering ? "Create account" : "Sign in"}
            </Button>
          </div>
        </form>
      )}
    </>
  )
}
