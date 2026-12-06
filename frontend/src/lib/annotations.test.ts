import { describe, expect, it } from "vitest"
import {
  appendStroke,
  boxFromPoints,
  cleanPolygon,
  hitShape,
  instanceAt,
  maskAt,
  pointInPolygon,
  removeInstance,
  setInstanceClass,
  setInstanceVehicleAssessment,
  shapeBounds,
  type Instance,
  type Stroke,
} from "@/lib/annotations"
import type { Point } from "@/lib/viewport"

const p = (x: number, y: number): Point => ({ x, y })

const stroke = (points: Point[], radius = 4, erase = false): Stroke => ({
  points,
  radius,
  erase,
})

const instance = (
  id: number,
  classKey: string,
  shape: Instance["shape"]
): Instance => ({
  id,
  classKey,
  shape,
})

describe("the geometry of an instance", () => {
  it("tells a point inside a polygon from one outside it", () => {
    const square = [p(0, 0), p(10, 0), p(10, 10), p(0, 10)]
    expect(pointInPolygon(p(5, 5), square)).toBe(true)
    expect(pointInPolygon(p(15, 5), square)).toBe(false)
    expect(pointInPolygon(p(5, 5), [])).toBe(false)
  })

  it("picks a polygon by its edge as well as by its inside", () => {
    const square = [p(0, 0), p(10, 0), p(10, 10), p(0, 10)]
    expect(hitShape({ kind: "polygon", points: square }, p(5, 5))).toBe(true)
    expect(hitShape({ kind: "polygon", points: square }, p(11, 5))).toBe(false)
    expect(hitShape({ kind: "polygon", points: square }, p(11, 5), 2)).toBe(true)
  })

  it("picks a mask within the width of one of its strokes", () => {
    const mask = { kind: "mask" as const, strokes: [stroke([p(2, 5), p(12, 5)], 3)] }
    expect(hitShape(mask, p(7, 7))).toBe(true)
    expect(hitShape(mask, p(7, 9))).toBe(false)
    expect(hitShape(mask, p(7, 9), 2)).toBe(true)
  })

  it("bounds a mask by its painted strokes, radius and all", () => {
    const mask = {
      kind: "mask" as const,
      strokes: [
        stroke([p(10, 10), p(20, 20)], 4),
        stroke([p(0, 0), p(50, 50)], 2, true),
      ],
    }
    expect(shapeBounds(mask)).toEqual({ x: 6, y: 6, width: 18, height: 18 })
    expect(shapeBounds({ kind: "mask", strokes: [] })).toBeNull()
  })
})

describe("finding the instance under the pointer", () => {
  it("takes the topmost one and skips a class that is hidden", () => {
    const under = instance(1, "mud", { kind: "box", x: 0, y: 0, width: 20, height: 20 })
    const over = instance(2, "bus", { kind: "box", x: 5, y: 5, width: 10, height: 10 })
    expect(instanceAt([under, over], p(10, 10), new Set())?.id).toBe(2)
    expect(instanceAt([under, over], p(10, 10), new Set(["bus"]))?.id).toBe(1)
    expect(instanceAt([under, over], p(50, 50), new Set())).toBeNull()
  })

  it("finds a mask past the geometry drawn over it, for the eraser", () => {
    const mask = instance(1, "mud", {
      kind: "mask",
      strokes: [stroke([p(0, 0), p(20, 20)], 3)],
    })
    const box = instance(2, "car", { kind: "box", x: 0, y: 0, width: 20, height: 20 })
    expect(maskAt([mask, box], p(10, 10), new Set())?.id).toBe(1)
    expect(maskAt([mask, box], p(10, 10), new Set(["mud"]))).toBeNull()
  })
})

describe("the shapes a tool makes", () => {
  it("builds a box from two corners in either direction", () => {
    expect(boxFromPoints(p(30, 20), p(10, 5))).toEqual({
      kind: "box",
      x: 10,
      y: 5,
      width: 20,
      height: 15,
    })
  })

  it("drops the point a double click repeats and the closing copy of the first", () => {
    expect(cleanPolygon([p(0, 0), p(10, 0), p(10, 10), p(10, 10)], 0.5)).toEqual([
      p(0, 0),
      p(10, 0),
      p(10, 10),
    ])
    expect(cleanPolygon([p(0, 0), p(10, 0), p(10, 10), p(0.1, 0.1)], 0.5)).toEqual([
      p(0, 0),
      p(10, 0),
      p(10, 10),
    ])
  })
})

describe("editing a list of instances", () => {
  it("changes one instance's class without touching the others", () => {
    const list = [
      instance(1, "mud", { kind: "box", x: 0, y: 0, width: 10, height: 10 }),
      instance(2, "car", { kind: "box", x: 5, y: 5, width: 10, height: 10 }),
    ]
    const next = setInstanceClass(list, 2, "bus")
    expect(next.map((i) => i.classKey)).toEqual(["mud", "bus"])
    expect(list[1].classKey).toBe("car")
  })

  it("keeps a vehicle assessment with its instance and clears it when reclassified", () => {
    const car = {
      ...instance(1, "car", { kind: "box", x: 0, y: 0, width: 10, height: 10 }),
      vehicleStatus: "stuck" as const,
      interventions: ["towed_by_vehicle"],
    }
    const assessed = setInstanceVehicleAssessment([car], 1, {
      vehicleStatus: "passing",
      difficulty: "slow",
    })
    expect(assessed[0]).toMatchObject({
      vehicleStatus: "passing",
      difficulty: "slow",
    })
    const reclassified = setInstanceClass(assessed, 1, "mud")
    expect(reclassified[0]).not.toHaveProperty("vehicleStatus")
    expect(reclassified[0]).not.toHaveProperty("interventions")
  })

  it("clears recovery links when the pulling vehicle is removed or reclassified", () => {
    const target = {
      ...instance(1, "loaded_truck", {
        kind: "box" as const,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
      }),
      vehicleStatus: "stuck" as const,
      recoveryVehicleId: 2,
    }
    const source = instance(2, "car", {
      kind: "box",
      x: 10,
      y: 10,
      width: 10,
      height: 10,
    })

    expect(removeInstance([target, source], source.id)[0]).not.toHaveProperty(
      "recoveryVehicleId"
    )
    expect(
      setInstanceClass([target, source], source.id, "person")[0]
    ).not.toHaveProperty("recoveryVehicleId")
  })

  it("clears an ATV link when its target is changed to a loaded truck", () => {
    const target = {
      ...instance(1, "car", {
        kind: "box" as const,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
      }),
      vehicleStatus: "stuck" as const,
      recoveryVehicleId: 2,
    }
    const source = instance(2, "atv", {
      kind: "box",
      x: 10,
      y: 10,
      width: 10,
      height: 10,
    })

    expect(
      setInstanceClass([target, source], target.id, "loaded_truck")[0]
    ).not.toHaveProperty("recoveryVehicleId")
  })

  it("adds a stroke to a mask and leaves geometry alone", () => {
    const mask = instance(1, "mud", {
      kind: "mask",
      strokes: [stroke([p(0, 0), p(5, 5)])],
    })
    const box = instance(2, "car", { kind: "box", x: 0, y: 0, width: 5, height: 5 })
    const next = appendStroke([mask, box], 1, stroke([p(5, 5), p(10, 10)], 2, true))
    expect(next[0].shape.kind === "mask" && next[0].shape.strokes).toHaveLength(2)
    expect(next[1]).toBe(box)
    expect(appendStroke([box], 2, stroke([p(0, 0)]))[0]).toBe(box)
  })

  it("removes an instance by id", () => {
    const list = [
      instance(1, "mud", { kind: "box", x: 0, y: 0, width: 10, height: 10 }),
      instance(2, "car", { kind: "box", x: 0, y: 0, width: 10, height: 10 }),
    ]
    expect(removeInstance(list, 1).map((i) => i.id)).toEqual([2])
    expect(list).toHaveLength(2)
  })
})
