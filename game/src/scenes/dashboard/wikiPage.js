// WIKI page of the dashboard (approved 2026-12-06): the asset wiki of the main menu (ui/wikiView.js),
// its selection and scroll kept in the session's dashboard memory.
import { drawWiki } from '../../ui/wikiView.js';

export function buildWikiPage(ui, R, ctx) {
  const { memory } = ctx;
  memory.wiki ??= {};
  const view = drawWiki(ui, R, memory.wiki, () => ctx.rebuild());
  return { wheel: (dy, p) => view.wheel(dy, p) };
}
