# Responsive UI screenshots

`npm run uishots` (in `game/`, against a running `npm run dev:ai` on port 5180) writes here:

- `<w>x<h>/<screen>.png`: the main screens at the size gate (800×400), the QA tool's 821×418 frame and the CrazyGames desktop sizes;
- with `--mp` (against `npm run dev -- --ai`, the Firebase emulators running too) also the multiplayer screens, live: `mp-friends`, `mp-newgame`, `mp-newgame-multi` (signed in: the cloud saves above the local cards, as with a CrazyGames account), `mp-lobby`, `mp-picker`, `mp-invite`, `mp-hud`, `mp-dash-*`, `mp-out`, `mp-result`; the emulator's sign-in lasts for the tab, so from the second size on the other screens are checked signed in too (the save window with cloud saves, for example);
- `report.json`: the text audit of every screen (`game/src/debug/uiAudit.js`: text under 11 CSS px, outside the canvas, or over another text).

The output is git-ignored; see [`plans/done/responsive-ui-plan.md`](../../plans/done/responsive-ui-plan.md#35-ellenőrzés-képernyőképek-a-cg-méreteken-m).
