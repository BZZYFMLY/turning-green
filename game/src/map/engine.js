// @ts-check
// The terrain generator's engine in the browser (plans/done/terrain-integration-plan.md 3.1): the Rust / WebAssembly module
// by default, the JavaScript reference when it cannot be loaded (an old browser, WebAssembly switched off). The two
// give the same map bit for bit (npm run determinism), so a player on the fallback is only slower.
import { initWasm, wasmReady } from '../sim/terrain/v2/wasm.js';
import wasmUrl from '../sim/terrain/v2/terrain.wasm?url';

/** @type {Promise<'js' | 'wasm'> | null} */
let loading = null;

/** Loads the engine once; answers which one runs. @returns {Promise<'js' | 'wasm'>} */
export function loadEngine() {
  loading ??= (async () => {
    if (typeof WebAssembly === 'undefined') return 'js';
    try {
      await initWasm(() => fetch(wasmUrl));
      return wasmReady() ? 'wasm' : 'js';
    } catch (e) {
      console.warn('terrain: the WebAssembly engine did not load, the JavaScript one runs', e);
      return 'js';
    }
  })();
  return loading;
}

export { wasmUrl };
