import { describe, expect, it } from "vitest"

import {
  BADGE_FIT,
  COVER_FIT,
  fitWithin,
  megabytes,
  pictureProblem,
} from "./pictureFile"

describe("fitWithin", () => {
  it("shrinks a camera's photo into the cover's box, keeping its shape", () => {
    expect(fitWithin(4000, 3000, COVER_FIT.box)).toEqual({ width: 2133, height: 1600 })
  })

  it("never enlarges a picture already inside the box", () => {
    expect(fitWithin(320, 64, BADGE_FIT.box)).toEqual({ width: 320, height: 64 })
  })
})

describe("pictureProblem", () => {
  it("accepts an SVG as a badge and refuses it as a cover", () => {
    expect(pictureProblem({ type: "image/svg+xml", size: 2_000 }, BADGE_FIT)).toBe("")
    expect(pictureProblem({ type: "image/svg+xml", size: 2_000 }, COVER_FIT)).toContain(
      "PNG, JPEG or WebP"
    )
  })

  it("says how large a file is and how large one can be", () => {
    expect(pictureProblem({ type: "image/jpeg", size: 60_000_000 }, COVER_FIT)).toBe(
      "The file is 60.0 MB. A file up to 50.0 MB can be read."
    )
  })
})

describe("megabytes", () => {
  it("counts a megabyte as 10^6 bytes", () => {
    expect(megabytes(2_500_000)).toBe("2.5 MB")
  })
})
