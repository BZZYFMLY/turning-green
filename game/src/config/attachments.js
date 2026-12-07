// @ts-check
// Attachments: the excavator stands on a mine, vehicles stand at warehouses (approved 2026-12-05).
// They take no grid cells; each host has a fixed number of places. Source: spec/buildings-and-tech-tree.md#rátétek.
//
// Positions are in the host model's footprint-centred space (metres, Three.js axes: x right, z towards the
// front where vehicles arrive). They come from the model scripts in assets/models/<slug>/scripts/:
// Blender (x, y) -> Three.js (x, -y), then shifted by the model's bounding-box centre (ModelLibrary centres models).
// Vehicle and excavator models face +z (Blender -Y); `rot` turns them around the vertical axis.

/** Which slot kind an attachment needs. */
export const ATTACH_KIND = {
  excavator: 'excavator',
  truck: 'small',
  'tanker-truck': 'small',
  'semi-truck': 'large',
};

/**
 * Places on each host. A vehicle slot gives either `rearZ` (the vehicle's back end, it extends towards +z)
 * or `frontZ` (its front end, it extends towards -z); an excavator slot gives the centre `z`.
 * @type {Record<string, {id: string, kind: 'excavator'|'small'|'large', x: number, z?: number, rearZ?: number, frontZ?: number, rot?: number}[]>}
 */
export const HOST_SLOTS = {
  // Painted excavator bay on the +X strip of the coal mine: Blender x 16.0..19.6, y -5.4..3.6 (model centre x 2.5,
  // y -2.5 with the 5 m forecourt).
  'coal-mine': [{ id: 'bay', kind: 'excavator', x: 15.3, z: -1.6 }],
  // Uranium mine: no painted bay; parked by the haul-road spur (Blender y -6.5), along the road.
  'uranium-mine': [{ id: 'yard', kind: 'excavator', x: 6.0, z: 8.3, rot: Math.PI / 2 }],
  // Small warehouse: one open roller gate at the front (Blender y -10 -> z 9.2 after centring);
  // the truck backs into it, its cab stays outside within the footprint.
  warehouse: [{ id: 'gate', kind: 'small', x: 0, frontZ: 12.0 }],
  // Loading warehouse: bay B (right, x 5.5) has a closed gate at z -0.75 -> small truck parked in front of it;
  // bay A (left, x -5.5) is open -> the semi-trailer is backed in, the tractor stands on the apron.
  'loading-warehouse': [
    { id: 'closed-gate', kind: 'small', x: 5.5, rearZ: 0.05 },
    { id: 'open-bay', kind: 'large', x: -5.5, rearZ: -6.75 },
  ],
};

export const isAttachment = (slug) => slug in ATTACH_KIND;
/** Host slugs that take a given attachment. */
export const hostsFor = (slug) => Object.keys(HOST_SLOTS).filter((h) => HOST_SLOTS[h].some((s) => s.kind === ATTACH_KIND[slug]));
