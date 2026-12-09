import { describe, expect, it } from "vitest"
import { exactMunicipalityMatch } from "@/lib/municipalityLookup"
import type { Municipality } from "@/lib/types"

const municipalities: Municipality[] = [
  { code: "1508159", name: "Uruará", state: "PA" },
  { code: "1504456", name: "Medicilândia", state: "PA" },
  { code: "9999999", name: "Bom Jardim", state: "MA" },
  { code: "8888888", name: "Bom Jardim", state: "RJ" },
]

describe("exact municipality lookup", () => {
  it("matches a municipality name without requiring accents", () => {
    expect(exactMunicipalityMatch(municipalities, "Uruara")).toEqual(municipalities[0])
  })

  it("matches a full IBGE code", () => {
    expect(exactMunicipalityMatch(municipalities, "1508159")).toEqual(municipalities[0])
  })

  it("leaves a duplicate municipality name for the user to disambiguate", () => {
    expect(exactMunicipalityMatch(municipalities, "Bom Jardim")).toBeNull()
  })

  it("does not treat a partial name as an exact match", () => {
    expect(exactMunicipalityMatch(municipalities, "Uru")).toBeNull()
  })
})
