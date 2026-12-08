// @ts-check
// Music tracks the player can choose from (approved 2026-12-06; Dual Air and Rock-Solid added 2026-12-08). Add a track: put the file into
// assets/music/ and add a line here. The choice shows in the settings from two tracks on.

/** @type {{ id: string, name: string, url: string }[]} */
export const MUSIC_TRACKS = [
  { id: 'zene', name: "Turnin' Green", url: new URL('../../../assets/music/zene.mp3', import.meta.url).href },
  { id: 'lonepeak', name: 'Dual Air', url: new URL('../../../assets/music/lonepeak-dual-air.mp3', import.meta.url).href },
  { id: 'mojo', name: 'Rock-Solid', url: new URL('../../../assets/music/mojo-rock-solid.mp3', import.meta.url).href },
];
export const MUSIC_IDS = MUSIC_TRACKS.map((t) => t.id);
