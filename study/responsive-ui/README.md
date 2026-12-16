# Responsive UI screenshots

`npm run uishots` (in `game/`, against a running `npm run dev:ai` on port 5180) writes here:

- `<w>x<h>/<screen>.png`: the main screens at the CrazyGames desktop sizes and the QA tool's 821×418 frame;
- `report.json`: the text audit of every screen (`game/src/debug/uiAudit.js`: text under 11 CSS px, outside the canvas, or over another text).

The output is git-ignored; see [`plans/responsive-ui-plan.md`](../../plans/responsive-ui-plan.md#35-ellenőrzés-képernyőképek-a-cg-méreteken-m).
