// Print the ops numbers and tuning suggestions from an exported stats file.
// Usage: node sim/ops-report.js games.json      (Export on the /admin page)
//        node sim/ops-report.js --demo          (made-up data, to see the format)
import { readFileSync } from 'node:fs';
import { normalize, aggregate, suggestions } from '../src/stats-aggregate.js';
import { demoRecords } from './demo-stats.js';
import { TUNING } from '../src/tuning.js';

const arg = process.argv[2];
if (!arg) { console.error('Usage: node sim/ops-report.js <games.json | --demo>'); process.exit(1); }
const recs = normalize(arg === '--demo' ? demoRecords() : JSON.parse(readFileSync(arg, 'utf8')));
const A = aggregate(recs, { targetWin: TUNING.adaptive.targetWin });
const pct = (x) => (x == null ? '   –  ' : (x * 100).toFixed(1).padStart(5) + '%');
console.log(`${A.overview.games} games, ${A.overview.installs} installs, median ${Math.round(A.overview.medianSecs / 60)} min / ${A.overview.medianThrows} throws\n`);
console.log('Player win rate          games   won   95% range        rated   shift');
for (const r of [...A.byDiff, ...A.byPlayers, ...A.byPersonality])
  console.log(`${r.label.padEnd(22)} ${String(r.n).padStart(6)} ${pct(r.rate)}  ${pct(r.ci[0])}–${pct(r.ci[1])}  ${pct(r.expected ?? r.fair)}  ${r.shift ?? ''}`);
for (const s of A.shells) console.log(`\nShells p=${s.p}: ${s.total} throws, chi-square p=${s.pValue.toFixed(4)} ` + s.rows.map((r) => `${r.t}:${pct(r.seen)}/${pct(r.expected)}`).join(' '));
console.log('\nSuggestions:');
for (const s of suggestions(A)) console.log(`- [${s.level}] ${s.text}${s.change ? '  tuning.json: ' + JSON.stringify(s.change) : ''}`);
