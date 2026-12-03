// The contrast check, moved from the roadmap repo's
// framework-map/scripts/check-contrast.ts: measures Jarvis's contrast rows
// (design/jarvis-contrast-rows.ts) against the token values and exits with 1
// if any row falls short of the contrast contract, names a colour the tokens
// lack, or one of Jarvis's own colours has no row.
//
// Usage: npm run contrast
import { checkContrast, minimumText, ratioText } from '../design/contrast';
import { JARVIS_COLOURS, JARVIS_CONTRAST_ROWS, JARVIS_OWN_COLOURS, PAPER } from '../design/jarvis-contrast-rows';

const { rows, findings } = checkContrast(JARVIS_CONTRAST_ROWS, JARVIS_COLOURS, PAPER, JARVIS_OWN_COLOURS);

for (const row of rows) {
  const colour = row.opacity === 1 ? row.colour : `${row.colour} @ ${row.opacity}`;
  console.log(
    `${row.name.padEnd(40)} ${colour.padEnd(22)} on ${row.surface.padEnd(14)} ${row.use.padEnd(10)} ${ratioText(row.ratio).padStart(8)} (minimum ${minimumText(row.minimum)})`,
  );
}

if (findings.length > 0) {
  console.error(`Jarvis failed the contrast check with ${findings.length} finding(s):`);
  for (const finding of findings) console.error(`  - ${finding}`);
  process.exit(1);
}

console.log(`Checked ${rows.length} contrast rows, no findings.`);
