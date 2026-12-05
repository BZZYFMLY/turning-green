// Page-lifetime objects shared by the scenes, created once in BootScene and never replaced:
// lib (ModelLibrary), cards (CardRenderer), audio (AudioController), plus the DOM root and the weak-machine check.
// A play session's Simulation and World are not here: GameScene owns them and hands them to the scenes above
// it through the GameSession (src/session/GameSession.js) in their launch data.
export const services = {
  /** @type {import('./assets/ModelLibrary.js').ModelLibrary} */ lib: null,
  /** @type {import('./cards/CardRenderer.js').CardRenderer} */ cards: null,
  /** @type {import('./audio/AudioController.js').AudioController} */ audio: null,
  /** @type {HTMLElement} */ root: null,
  weak: { weak: false, renderer: '' },
};
