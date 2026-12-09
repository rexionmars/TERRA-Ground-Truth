import { describe, expect, it } from "vitest"
import { TAXONOMY, TAXONOMY_CLASSES, taxonomyClass, taxonomyGroupOf } from "./taxonomy"

describe("the taxonomy of the Transamazônica", () => {
  it("holds the groups and every class the field sheet lists", () => {
    expect(TAXONOMY.map((g) => g.label)).toEqual([
      "Road surface",
      "Road geometry",
      "Vehicles",
      "Infrastructure",
      "People",
    ])
    expect(TAXONOMY.map((g) => g.classes.length)).toEqual([7, 5, 9, 4, 1])
    expect(TAXONOMY_CLASSES).toHaveLength(26)
    expect(TAXONOMY_CLASSES.map((c) => c.key)).toContain("standing_water")
    expect(TAXONOMY_CLASSES.map((c) => c.key)).toContain("pickup_4x4")
    expect(TAXONOMY_CLASSES.map((c) => c.key)).toContain("atv")
    expect(TAXONOMY_CLASSES.map((c) => c.key)).toContain("person")
    expect(TAXONOMY_CLASSES.map((c) => c.key)).toContain("road_sign")
  })

  it("names each class once, with a colour of its own", () => {
    const keys = TAXONOMY_CLASSES.map((c) => c.key)
    expect(new Set(keys).size).toBe(keys.length)
    const colours = TAXONOMY_CLASSES.map((c) => c.color)
    expect(new Set(colours).size).toBe(colours.length)
    for (const c of TAXONOMY_CLASSES) expect(c.color).toMatch(/^#[0-9a-f]{6}$/)
  })

  it("finds a class and its group by key, and nothing for an unknown one", () => {
    expect(taxonomyClass("crater")?.label).toBe("Crater")
    expect(taxonomyGroupOf("crater")?.key).toBe("road_geometry")
    expect(taxonomyClass("no_such_class")).toBeNull()
    expect(taxonomyGroupOf("no_such_class")).toBeNull()
  })
})
