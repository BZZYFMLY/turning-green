// TUTORIAL page of the dashboard (spec/tutorial.md): the tutorial of the main menu (ui/tutorialView.js),
// its chapter kept in the session's dashboard memory.
import { drawTutorial } from '../../ui/tutorialView.js';

export function buildTutorialPage(ui, R, ctx) {
  const { memory } = ctx;
  memory.tutorial ??= {};
  const view = drawTutorial(ui, R, memory.tutorial, () => ctx.rebuild());
  return { wheel: (dy, p) => view.wheel(dy, p) };
}
