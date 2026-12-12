// Build bots from plain JSON specs so they can cross worker-thread boundaries.
// Spec examples: {type:'random'} {type:'prototype'} {type:'heuristic', weights:'tuned'}
// {type:'expert', rollouts:64} {type:'skill', skill:60, personality:'camper'}
import { randomBot, prototypeBot, heuristicBot, rolloutBot, searchBot } from './bots.js';
import { HAND_WEIGHTS } from './eval.js';
import { WEIGHTS } from './weights.js';
import { skillBot } from './skill.js';

export function resolveWeights(w) {
  if (!w) return WEIGHTS.tuned;
  if (typeof w === 'string') {
    if (w === 'hand') return HAND_WEIGHTS;
    if (!WEIGHTS[w]) throw new Error('unknown weights ' + w);
    return WEIGHTS[w];
  }
  if (w.two) return { two: Float64Array.from(w.two), multi: Float64Array.from(w.multi) };
  return Float64Array.from(w);
}

export function makeBot(spec) {
  switch (spec.type) {
    case 'random': return randomBot();
    case 'prototype': return prototypeBot();
    case 'heuristic': return heuristicBot(resolveWeights(spec.weights), spec.name ?? 'heuristic');
    case 'expert': return rolloutBot({ rollouts: spec.rollouts ?? 64, policyWeights: resolveWeights(spec.weights), name: spec.name ?? 'expert' });
    case 'search': return searchBot({ depth: spec.depth ?? 2, weights: resolveWeights(spec.weights), name: spec.name ?? 'search' });
    case 'skill': return skillBot(spec);
    default: throw new Error('unknown bot type ' + spec.type);
  }
}

export const label = (spec) => spec.label ?? [spec.type, spec.weights && typeof spec.weights === 'string' ? spec.weights : '', spec.rollouts ?? spec.depth ?? '', spec.skill ?? (spec.level != null ? 'L' + spec.level : ''), spec.personality ?? ''].filter((x) => x !== '').join(':');
