import { fold } from "@/lib/recordList"
import type { Municipality } from "@/lib/types"

export function exactMunicipalityMatch(
  matches: Municipality[],
  query: string
): Municipality | null {
  const term = query.trim()
  if (!term) return null
  const exact = matches.filter(
    (municipality) =>
      municipality.code === term || fold(municipality.name) === fold(term)
  )
  return exact.length === 1 ? exact[0] : null
}
