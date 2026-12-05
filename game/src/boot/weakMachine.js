// Detects a browser that draws WebGL in software (no graphics acceleration).
// Spec: spec/pause-menu.md#gyenge-gépek. Two signals: the browser refuses a context with
// failIfMajorPerformanceCaveat, or the renderer string names a software rasterizer.
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|mesa offscreen/i;

export function detectWeakMachine() {
  try {
    const c = document.createElement('canvas');
    const strict = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true })
      ?? c.getContext('webgl', { failIfMajorPerformanceCaveat: true });
    if (!strict) return { weak: true, renderer: 'performance caveat' };
    const info = strict.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(strict.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    strict.getExtension('WEBGL_lose_context')?.loseContext();
    return { weak: SOFTWARE.test(renderer), renderer };
  } catch {
    return { weak: true, renderer: 'unknown' };
  }
}
