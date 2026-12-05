---
name: tech-tree-economy-auditor
description: "Audit and complete this game's building and technology-tree specification by comparing every model under assets/models/ with spec/buildings-and-tech-tree.md and the player-challenge direction in spec/game-dilemma.md. Use when reviewing or adding buildings, technologies, unlock prerequisites, production inputs/outputs, pollution, or dollar costs; also trigger on tech tree, economy balance, and asset-to-spec audit requests."
---

# Tech Tree and Economy Auditor

## Purpose

Maintain a coherent, believable, and playable technology tree for the `turning-green` game. Reconcile the 3D model inventory with the written building spec, then identify and, when asked to complete the spec, fill gaps in technology prerequisites, production, resource consumption, pollution, and costs.

The canonical skill is `.github/skills/tech-tree-economy-auditor/SKILL.md`. Keep the Claude copy at `.claude/skills/tech-tree-economy-auditor/SKILL.md` identical.

## Required sources

Read these project files before making recommendations or edits:

- `AGENTS.md` for repository conventions.
- `spec/buildings-and-tech-tree.md` for current resources, rates, prices, building data, dependencies, and unresolved questions.
- `spec/game-dilemma.md` for the intended player challenges and the game's central dilemma.
- All direct child folders of `assets/models/` for the available model slugs and their contents.

Also read a linked spec (for example `spec/dashboard.md`) when its economy or UI rules affect the recommendation. Treat `spec/` as the source of truth; do not change game code or 3D assets as part of a spec audit unless explicitly asked.

The current `spec/game-dilemma.md` establishes the approved core direction: balance economic growth against protecting nature. Treat its specific thresholds, prices, production values, and items explicitly marked as proposals or open questions as unapproved. The dilemma should emerge from ongoing building, production, resource-retention, and sale decisions, not from a separate dialogue or surprise event. Preserve visible, forecastable consequences for finances, supplies, emissions, and nature. Do not introduce population satisfaction, jobs, or social conflict as core pressures; these are explicitly out of scope.

If `spec/game-dilemma.md` is empty or missing in a future checkout, state that the design intent could not be verified. Do not invent or claim a specific player challenge. You may make clearly marked, reversible balance proposals consistent with the established direction, but ask the user before resolving any decision that would materially redefine the game's core challenge.

## Audit workflow

1. **Inventory models.** List each immediate subfolder in `assets/models/` and record its slug and relevant files (`.glb`, `.blend`, previews, and scripts). Ignore backup files such as `.blend1` as separate assets. Read a model script only when it helps identify the asset; never treat geometry alone as proof of its gameplay role or statistics.
2. **Classify and match.** Compare every slug with the buildings and tech tree. Classify unmatched assets (for example building, extractor, transport, nature/mitigation, or uncertain). Flag spec entries without a matching model, duplicate/variant models, ambiguous slugs, and assets that should not automatically become technologies.
3. **Check the design direction.** Use the dilemma spec to judge whether the tree creates its intended trade-offs between sustainable production, financial reserves, reliable supply, and environmental impact. Check that dirty and clean options, their costs, timing, dependencies, and resource constraints create meaningful choices rather than one obvious dominant path. Ensure the player can see important costs and likely supply/emissions consequences before committing. Do not turn illustrative examples or open questions in the dilemma spec into approved mechanics. If the dilemma spec is empty, make this limitation explicit.
4. **Audit each technology/building.** Check for:
   - tier and prerequisite technology/building(s);
   - unlock/research cost in dollars;
   - separate construction cost in dollars (and upgrade cost only where upgrades exist);
   - operating inputs, including raw materials, energy, and fuel, with quantities and rates;
   - produced resources/services, quantities, and rates;
   - pollution impact and its measurement interval;
   - special effects, limits, and model slug.
5. **Resolve gaps and contradictions.** For an execution request to complete the spec, edit `spec/buildings-and-tech-tree.md` directly. Preserve established facts and formatting where practical. Add missing model-backed entries and clearly label invented balancing values as proposals. Update both the readable technology table and its diagram when dependencies change. Keep open questions that still need a decision; do not silently turn a proposal into approved canon.
6. **Validate the whole chain.** Check units and time intervals are consistent; inputs can be produced, purchased, or supplied by an explicitly documented starting resource; outputs and prices are consistent with the resource price table; no technology is unreachable; and no accidental dependency cycle exists. Surface startup deadlocks, resource shortages, and non-viable transitions between tiers.
7. **Report evidence.** Summarize model/spec matches, additions or corrections, balancing assumptions, unresolved decisions, and files changed. Distinguish observed project data from inferred or proposed game values.

## Data and balancing rules

- Keep all production and consumption rates on the spec's declared time basis (currently units per minute). Keep emissions on its declared basis too (currently pollution points per minute); do not silently convert game points to real-world tonnes or kilograms of CO2e.
- Keep three monetary concepts separate: technology unlock/research price, building construction price, and resource sale price. Do not substitute net revenue for any of them. Include upgrade prices only if the upgrade system is specified.
- List every operational input and output explicitly. Use `—` only when there truly is no input/output; use `TBD` for unknown data and explain why it remains unknown.
- Record emissions as a signed operating effect using the spec's convention: positive values pollute; negative values remove or absorb pollution. State whether the figure assumes full-rate operation and what area or neighboring-building effects apply.
- Preserve existing prices and numeric values unless the spec labels them provisional or the user requests recalibration. When a value is missing, provide a reasoned **proposal**, not a purported real-world fact.
- Real-world references can inform relative costs, resource intensity, and emissions. Prefer reliable primary or institutional sources (for example government energy/mining data, regulators, or international energy agencies). Cite sources next to the relevant rationale when external research is used. Real construction costs vary by place, year, and capacity; convert them to a clearly identified game-balance assumption rather than presenting them as exact in-game prices.
- Check economic consistency against the existing resource-price table, but do not optimize solely for profit: the game should preserve the intended environmental and strategic trade-offs.
- Keep each model slug traceable to its folder. Do not infer missing buildings from unrelated model folders, and do not invent a 3D model where none exists.
- Do not modify asset files, gameplay implementation, or unrelated specifications during a focused tech-tree audit.

## Expected spec completeness

For each gameplay-relevant model/building, ensure the spec either provides or explicitly marks as unresolved:

| Field | Required meaning |
|---|---|
| Model / slug | Exact folder name under `assets/models/` |
| Tier and prerequisites | What technology must be unlocked first |
| Unlock cost | Dollars paid to make the technology/building available |
| Construction cost | Dollars paid to place one building |
| Inputs | Raw materials and operating resources consumed per declared interval |
| Outputs / effect | Materials or service produced per declared interval |
| Pollution | Signed pollution effect per declared interval |
| Status / rationale | Existing value, sourced real-world reference, or clearly labeled game proposal |

Vehicles, storage, and natural features may have no conventional production flow. Document their function and relevant costs/effects instead of forcing them into a producer template.

## Completion report

End with a concise report containing:

- how many model folders were inventoried and how many matched the spec;
- which missing or inconsistent fields were filled or flagged;
- the key balancing assumptions and any unresolved player-challenge decisions;
- the exact files changed.
