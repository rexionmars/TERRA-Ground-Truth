import { useState } from "react"
import { api, errorText } from "@/lib/api"
import { useAccount } from "@/components/AccountProvider"
import { Button, cn, Dialog, ErrorLine, Field, inputClass } from "@/components/ui"

/**
 * Signing in, or registering, with the account TERRA's applications share:
 * the same email and password open TERRA Earth Observation, and signing in
 * here signs in there.
 */
export function AccountDialog({ mode }: { mode: "sign-in" | "register" }) {
  const { show, setUser } = useAccount()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const registering = mode === "register"

  const submit = async () => {
    setError("")
    setBusy(true)
    try {
      const u = registering
        ? await api.register(email.trim(), password, displayName.trim())
        : await api.signIn(email.trim(), password)
      setUser(u)
      show(null)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const ready =
    email.trim() !== "" &&
    password !== "" &&
    (!registering || displayName.trim() !== "")

  return (
    <Dialog
      eyebrow="TERRA account"
      title={registering ? "Create an account" : "Sign in"}
      onClose={() => show(null)}
      footer={
        <>
          <Button onClick={() => show(null)}>Cancel</Button>
          <Button
            tone="primary"
            size="commit"
            disabled={busy || !ready}
            onClick={() => void submit()}
          >
            {busy ? "…" : registering ? "Create account" : "Sign in"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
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
                show(m)
              }}
              className={cn(
                "inline-flex h-7 items-center rounded-sm border px-2 text-label transition-colors",
                mode === m
                  ? "border-primary/55 bg-accent-dim text-foreground"
                  : "border-line/40 bg-control text-muted-foreground hover:bg-hover hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-label text-muted-foreground">
          One account for TERRA&apos;s applications on this computer: it opens TERRA
          Earth Observation too, and signing in or out in either signs in or out of
          both. It is kept on this computer only, with the password as a hash.
        </p>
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
        {/* Enter submits from any field. */}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
        <ErrorLine text={error} onDismiss={() => setError("")} />
      </form>
    </Dialog>
  )
}
