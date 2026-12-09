import { useEffect, useRef, useState } from "react"
import { api, errorText } from "@/lib/api"
import { exactMunicipalityMatch } from "@/lib/municipalityLookup"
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
      <div className={cn("relative", matches.length > 0 && "z-30")}>
        <input
          className={inputClass}
          aria-label="Municipality"
          placeholder="Type a municipality name or IBGE code"
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
        />
        {matches.length > 0 && (
          <ul className="panel-scroll absolute inset-x-0 top-full z-30 mt-1 max-h-40 overflow-y-auto rounded-sm border border-border bg-panel py-1 shadow-lg">
            {matches.map((m) => (
              <li key={m.code}>
                <button
                  type="button"
                  disabled={disabled}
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
      </div>
      <div className="min-h-4">
        {query.trim().length >= 2 && matches.length === 0 && !error && (
          <span className="text-meta text-muted-foreground">
            No open municipality of the boundary file matches.
          </span>
        )}
        {error && <span className="text-meta text-destructive-quiet">{error}</span>}
      </div>
    </div>
  )
}

export function MunicipalityNameInput({
  label,
  placeholder,
  value,
  onChange,
  onSelect,
  onReserved,
  onValidityChange,
  disabled,
}: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  onSelect: (municipality: Municipality) => void
  onReserved: () => void
  onValidityChange: (valid: boolean) => void
  disabled?: boolean
}) {
  const [query, setQuery] = useState(value)
  const [matches, setMatches] = useState<Municipality[]>([])
  const [selected, setSelected] = useState<Municipality | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [searching, setSearching] = useState(false)
  const editingRef = useRef(false)
  const selectedRef = useRef<Municipality | null>(null)
  const onChangeRef = useRef(onChange)
  const onSelectRef = useRef(onSelect)
  const onReservedRef = useRef(onReserved)
  const onValidityChangeRef = useRef(onValidityChange)
  onChangeRef.current = onChange
  onSelectRef.current = onSelect
  onReservedRef.current = onReserved
  onValidityChangeRef.current = onValidityChange

  useEffect(() => {
    if (selectedRef.current?.name === value) {
      editingRef.current = false
      setQuery(value)
    } else if (!editingRef.current) {
      selectedRef.current = null
      setSelected(null)
      setQuery(value)
    }
  }, [value])

  useEffect(() => {
    const term = query.trim()
    if (selectedRef.current?.name === query) {
      setSelected(selectedRef.current)
      setMatches([])
      setSearching(false)
      onValidityChangeRef.current(true)
      return
    }
    onValidityChangeRef.current(term === "")
    if (term.length < 2) {
      setMatches([])
      setError("")
      setSearching(false)
      return
    }
    let live = true
    setSearching(true)
    const timeout = window.setTimeout(() => {
      api
        .searchMunicipalities(term)
        .then((result) => {
          if (!live) return
          setError("")
          if (result.reserved) {
            editingRef.current = false
            selectedRef.current = null
            setQuery("")
            setSelected(null)
            setMatches([])
            setSearching(false)
            onReservedRef.current()
            onValidityChangeRef.current(true)
            return
          }
          const exact = exactMunicipalityMatch(result.matches, term)
          if (exact) {
            editingRef.current = false
            selectedRef.current = exact
            setSelected(exact)
            setQuery(exact.name)
            setMatches([])
            setNotice("")
            setSearching(false)
            onSelectRef.current(exact)
            onValidityChangeRef.current(true)
          } else if (result.matches.length === 0) {
            editingRef.current = false
            selectedRef.current = null
            setSelected(null)
            setQuery("")
            setMatches([])
            setNotice("No municipality matched. The field was cleared.")
            setSearching(false)
            onChangeRef.current("")
            onValidityChangeRef.current(true)
          } else {
            setSelected(null)
            setMatches(result.matches)
            setSearching(false)
          }
        })
        .catch((e) => {
          if (!live) return
          setError(errorText(e))
          setSearching(false)
        })
    }, 200)
    return () => {
      live = false
      window.clearTimeout(timeout)
    }
  }, [query])

  const choose = (municipality: Municipality) => {
    editingRef.current = false
    selectedRef.current = municipality
    setSelected(municipality)
    setQuery(municipality.name)
    setMatches([])
    setError("")
    setNotice("")
    setSearching(false)
    onSelectRef.current(municipality)
    onValidityChangeRef.current(true)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className={cn("relative", matches.length > 0 && "z-30")}>
        <input
          className={inputClass}
          aria-label={`${label} municipality`}
          placeholder={placeholder}
          value={query}
          disabled={disabled}
          onChange={(e) => {
            editingRef.current = e.target.value.trim() !== ""
            selectedRef.current = null
            setSelected(null)
            setQuery(e.target.value)
            setMatches([])
            setError("")
            setNotice("")
            onValidityChangeRef.current(e.target.value.trim() === "")
            if (e.target.value.trim() === "") onChangeRef.current("")
          }}
        />
        {matches.length > 0 && (
          <ul className="panel-scroll absolute inset-x-0 top-full z-30 mt-1 max-h-40 overflow-y-auto rounded-sm border border-border bg-panel py-1 shadow-lg">
            {matches.map((municipality) => (
              <li key={municipality.code}>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => choose(municipality)}
                  className="flex w-full items-baseline gap-2 px-2 py-1 text-left text-label hover:bg-hover"
                >
                  <span className="text-foreground">
                    {municipality.name} ({municipality.state})
                  </span>
                  <span className="telemetry text-meta text-muted-foreground">
                    {municipality.code}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selected && (
        <span className="telemetry text-meta text-muted-foreground">
          IBGE {selected.code} · {selected.state}
        </span>
      )}
      <div className="min-h-4">
        {query.trim() !== "" && !selected && !error && matches.length === 0 && (
          <span className="text-meta text-muted-foreground">
            {searching
              ? "Searching municipalities…"
              : query.trim().length < 2
                ? "Enter at least two characters to search."
                : "No municipality matches. Correct the name or clear the field."}
          </span>
        )}
        {error && <span className="text-meta text-destructive-quiet">{error}</span>}
        {notice && <span className="text-meta text-muted-foreground">{notice}</span>}
      </div>
    </div>
  )
}
