// Prints the TECH TREE layout (src/scenes/dashboard/techTreeLayout.js): the columns top to bottom and the number
// of line crossings. `node scripts/techTreeLayout.mjs`
import { TECHS } from '../src/config/buildings.js';
import { layoutTechTree, countCrossings } from '../src/scenes/dashboard/techTreeLayout.js';

const L = layoutTechTree(TECHS);
L.columns.forEach((c, k) => {
  const names = Object.entries(L.nodes).filter(([, n]) => n.col === k).sort((a, b) => a[1].y - b[1].y).map(([s]) => s);
  console.log(`column ${k} (tier ${c.tiers.join('-')}): ${names.join(', ')}`);
});
console.log(`size ${Math.round(L.width)} x ${Math.round(L.height)}, ${L.edges.length} lines, ${countCrossings(L.edges)} crossings`);
