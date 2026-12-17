// Landscape-type colours shared by the 3D view and the 2D map (presentation only, not part of game/src/sim/terrain/v2/).
// The meadow is the game's ground colour (#7fa35a, spec/buildings-and-tree.md#pálya, Terepszín).
export const BIOME_COLOR = {
  sea: [0x3d, 0x6b, 0x8a],
  shore: [0xd6, 0xc8, 0x98],
  meadow: [0x7f, 0xa3, 0x5a],
  steppe: [0xb5, 0xae, 0x68],
  woodland: [0x5d, 0x86, 0x43],
  conifer: [0x45, 0x66, 0x3e],
  rock: [0x8c, 0x87, 0x80],
  snow: [0xf2, 0xf6, 0xfb],
  cliff: [0x74, 0x6d, 0x66],
};

export const BIOME_LABEL = {
  sea: 'tenger', shore: 'part', meadow: 'mező', steppe: 'száraz puszta', woodland: 'erdővidék',
  conifer: 'fenyves', rock: 'sziklás', snow: 'havas', cliff: 'sziklafal',
};

export const HOME_COLORS = ['#ff4d4d', '#4da6ff', '#ffd24d', '#7dff6b', '#ff8cf0', '#ff9f3d', '#5ef2e6', '#c39bff'];
