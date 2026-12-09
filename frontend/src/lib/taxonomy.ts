/*
  The classes an annotator may draw over a frame, grouped as the field sheet
  of the Transamazônica groups them. The keys are the stable names a saved
  annotation will carry; the labels are what the interface shows.

  The four groups take a hue each and the classes of a group step through it
  by lightness, so a reader tells the group at a glance and the class by its
  tone and its label. A colour is never the only sign of a class.
*/

export interface TaxonomyClass {
  key: string
  label: string
  /** #rrggbb, drawn as a translucent fill under a solid outline */
  color: string
}

export interface TaxonomyGroup {
  key: string
  label: string
  color: string
  classes: TaxonomyClass[]
}

export const TAXONOMY: TaxonomyGroup[] = [
  {
    key: "road_surface",
    label: "Road surface",
    color: "#c0811a",
    classes: [
      { key: "mud", label: "Mud", color: "#f2e85c" },
      { key: "standing_water", label: "Standing water", color: "#e4cf3f" },
      { key: "wet_surface", label: "Wet surface", color: "#d9b62e" },
      { key: "dry_soil", label: "Dry soil", color: "#ce9d1f" },
      { key: "loose_material", label: "Loose material", color: "#c0811a" },
      { key: "gravel", label: "Gravel", color: "#a96714" },
      { key: "vegetation", label: "Vegetation", color: "#8e520f" },
    ],
  },
  {
    key: "road_geometry",
    label: "Road geometry",
    color: "#e04c36",
    classes: [
      { key: "rut", label: "Rut", color: "#ff8b7b" },
      { key: "crater", label: "Crater", color: "#f26b57" },
      { key: "erosion", label: "Erosion", color: "#e04c36" },
      { key: "road_edge", label: "Road edge", color: "#c93b24" },
      { key: "passable_area", label: "Passable area", color: "#a82f1b" },
    ],
  },
  {
    key: "vehicles",
    label: "Vehicles",
    color: "#0b82c2",
    classes: [
      { key: "motorcycle", label: "Motorcycle", color: "#a6dff8" },
      { key: "car", label: "Car", color: "#78ccf1" },
      { key: "pickup_4x4", label: "4x4 pickup", color: "#4db4e6" },
      { key: "pickup_4x2", label: "4x2 pickup", color: "#269bd8" },
      { key: "bus", label: "Bus", color: "#0b82c2" },
      { key: "school_bus", label: "School bus", color: "#0072b2" },
      { key: "loaded_truck", label: "Loaded truck", color: "#0b5c93" },
      { key: "tractor", label: "Tractor", color: "#3f5fa8" },
      { key: "atv", label: "All-terrain vehicle (ATV)", color: "#244b78" },
    ],
  },
  {
    key: "infrastructure",
    label: "Infrastructure",
    color: "#22b985",
    classes: [
      { key: "bridge", label: "Bridge", color: "#8fe3bd" },
      { key: "culvert", label: "Culvert", color: "#57d0a0" },
      { key: "drainage", label: "Drainage", color: "#22b985" },
      { key: "road_sign", label: "Road sign", color: "#009e73" },
    ],
  },
  {
    key: "people",
    label: "People",
    color: "#a15cc4",
    classes: [{ key: "person", label: "Person", color: "#a15cc4" }],
  },
]

/** Every class of the taxonomy, in the order the groups list them. */
export const TAXONOMY_CLASSES: TaxonomyClass[] = TAXONOMY.flatMap((g) => g.classes)

/** The class a key names, or null for a key this build does not know. */
export function taxonomyClass(key: string): TaxonomyClass | null {
  return TAXONOMY_CLASSES.find((c) => c.key === key) ?? null
}

/** The group a key names, or null for a key this build does not know. */
export function taxonomyGroupOf(key: string): TaxonomyGroup | null {
  return TAXONOMY.find((g) => g.classes.some((c) => c.key === key)) ?? null
}

export function isVehicleClassKey(key: string): boolean {
  return taxonomyGroupOf(key)?.key === "vehicles"
}
