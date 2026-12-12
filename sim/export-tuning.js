#!/usr/bin/env node
// Write the current full tuning (defaults + weights + calibration) to tuning.json.
import { writeFileSync } from 'node:fs';
import { exportTuning } from '../src/tuning.js';
writeFileSync(new URL('../tuning.json', import.meta.url), JSON.stringify(exportTuning(), null, 1) + '\n');
console.log('wrote tuning.json');
