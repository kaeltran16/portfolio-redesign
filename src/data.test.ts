import { describe, expect, it } from 'vitest';
import { projects, type Visual } from './data';

const consoleOf = <P extends 'siem' | 'arc'>(product: P) => {
  const visual = projects.find(p => p.slug === product)?.visual;
  if (visual?.kind !== 'console' || visual.product !== product) throw new Error(`${product} has no console`);
  return visual as Extract<Visual, { product: P }>;
};

describe('scene steps', () => {
  it('gives arc and siem 6 steps each', () => {
    expect(consoleOf('arc').steps).toHaveLength(6);
    expect(consoleOf('siem').steps).toHaveLength(6);
  });

  it('lights each arc panel in exactly one step, telling the initiative in order', () => {
    expect(consoleOf('arc').steps.map(s => s.panel)).toEqual(['initiative', 'run', 'worker', 'ask', 'phone', 'diff']);
  });

  it('lights each siem panel in exactly one step, telling the attack in order', () => {
    expect(consoleOf('siem').steps.map(s => s.panel)).toEqual(['events', 'risk', 'intel', 'chain', 'alerts', 'agent']);
  });

  it.each(['arc', 'siem'] as const)('gives every %s step a command and a caption', product => {
    for (const { verb, query, caption } of consoleOf(product).steps) {
      for (const text of [verb, query, caption]) expect(text.trim()).not.toBe('');
    }
  });

  it('walks opal through its four tabs in order, each screen with its own capture, alt and caption', () => {
    const visual = projects.find(p => p.slug === 'opal')?.visual;
    if (visual?.kind !== 'phone') throw new Error('opal has no phone');
    expect(visual.screens.map(s => s.name)).toEqual(['Today', 'Areas', 'Workout', 'You']);
    // vitest imports an image as its path, astro as metadata; either way four distinct imports
    expect(new Set(visual.screens.map(s => s.image)).size).toBe(4);
    for (const { alt, caption } of visual.screens) {
      for (const text of [alt, caption]) expect(text.trim()).not.toBe('');
    }
  });

  it('tells siem about the invented attack only', () => {
    const text = consoleOf('siem').steps.flatMap(s => [s.query, s.caption]).join('\n');
    const ips = new Set(text.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g));
    expect([...ips]).toEqual(['203.0.113.61']);
  });
});
