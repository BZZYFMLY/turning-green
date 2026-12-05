// Long-lived objects shared by the scenes. Each has one owner that creates and disposes it:
// - lib (ModelLibrary), cards (CardRenderer), audio: created once in PreloadScene, live for the whole page;
// - sim and world: created by GameScene for one play session and disposed when it shuts down.
export const services = {
  /** @type {import('./assets/ModelLibrary.js').ModelLibrary} */ lib: null,
  /** @type {import('./cards/CardRenderer.js').CardRenderer} */ cards: null,
  /** @type {import('./audio/AudioController.js').AudioController} */ audio: null,
  /** @type {import('./sim/simulation.js').Simulation} */ sim: null,
  /** @type {import('./world/World.js').World} */ world: null,
  /** @type {HTMLElement} */ root: null,
  weak: { weak: false, renderer: '' },
};
