import { useEffect, useState } from "react"
import { api, errorText } from "@/lib/api"
import type { Municipality } from "@/lib/types"
import { X } from "@/components/icons"
import { cn, inputClass } from "@/components/ui"

/**
 * The municipalities of a place, chosen by name or IBGE code from the open
 * ones. A reserved municipality is never listed; when the typed text names
 * one, the text is cleared and the form is told, without the name.
 */
export function MunicipalityPicker({
  chosen,
  onChange,
  onReserved,
  disabled,
}: {
  chosen: Municipality[]
  onChange: (m: Municipality[]) => void
  onReserved: () => void
  disabled?: boolean
}) {
  const [query, setQuery] = useState("")
  const [matches, setMatches] = useState<Municipality[]>([])
  const [error, setError] = useState("")

  useEffect(() => {
    if (query.trim().length < 2) {
      setMatches([])
      return
    }
    let live = true
    const t = window.setTimeout(() => {
      api
        .searchMunicipalities(query)
        .then((r) => {
          if (!live) return
          setError("")
          if (r.reserved) {
            setQuery("")
            setMatches([])
            onReserved()
            return
          }
          setMatches(r.matches)
        })
        .catch((e) => live && setError(errorText(e)))
    }, 200)
    return () => {
      live = false
      window.clearTimeout(t)
    }
  }, [query, onReserved])

  const add = (m: Municipality) => {
    if (!chosen.some((c) => c.code === m.code)) onChange([...chosen, m])
    setQuery("")
    setMatches([])
  }

  return (
    <div className="flex flex-col gap-1.5">
      {chosen.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {chosen.map((m) => (
            <span
              key={m.code}
              className="inline-flex h-7 items-center gap-1 rounded-sm border border-primary/80 bg-accent-dim pr-1 pl-2 text-label"
            >
              {m.name} ({m.state}){" "}
              <span className="telemetry text-meta text-muted-foreground">
                {m.code}
              </span>
              <button
                type="button"
                aria-label={`Remove ${m.name}`}
                title="Remove"
                disabled={disabled}
                onClick={() => onChange(chosen.filter((c) => c.code !== m.code))}
                className="flex size-5 items-center justify-center rounded-sm text-muted-foreground hover:bg-hover hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        className={inputClass}
        aria-label="Municipality"
        placeholder="Type a municipality name or IBGE code"
        value={query}
        disabled={disabled}
        onChange={(e) => setQuery(e.target.value)}
      />
      {matches.length > 0 && (
        <ul className="panel-scroll max-h-40 overflow-y-auto rounded-sm border border-border bg-sunk py-1">
          {matches.map((m) => (
            <li key={m.code}>
              <button
                type="button"
                onClick={() => add(m)}
                className={cn(
                  "flex w-full items-baseline gap-2 px-2 py-1 text-left text-label hover:bg-hover"
                )}
              >
                <span className="text-foreground">
                  {m.name} ({m.state})
                </span>
                <span className="telemetry text-meta text-muted-foreground">
                  {m.code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {query.trim().length >= 2 && matches.length === 0 && !error && (
        <span className="text-meta text-muted-foreground">
          No open municipality of the boundary file matches.
        </span>
      )}
      {error && <span className="text-meta text-destructive-quiet">{error}</span>}
    </div>
  )
}
