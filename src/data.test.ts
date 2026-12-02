import { describe, expect, it } from 'vitest';
import { metaDescription, projects, SEARCH_SNIPPET_CHARS, type Visual } from './data';
import { placeShots } from './lib/shots';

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
    expect(visual.screens.map(s => s.name)).toEqual(['Today', 'Pal', 'Workout', 'You']);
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

describe('case shots', () => {
  const projectOf = (slug: string) => {
    const project = projects.find(p => p.slug === slug);
    if (!project) throw new Error(`no project ${slug}`);
    return project;
  };
  const placesOf = (slug: string) =>
    (projectOf(slug).shots ?? []).map(({ name, at, alsoAt }) => ({ name, at, alsoAt }));

  it('places arc’s shots beside the paragraphs they show, in text order', () => {
    expect(placesOf('arc')).toEqual([
      { name: 'Hub', at: { heading: 'What it is', paragraph: 0 }, alsoAt: [{ heading: 'Work bigger than one run', paragraph: 0 }] },
      { name: 'Brainstorm', at: { heading: 'Design before code', paragraph: 0 }, alsoAt: undefined },
      { name: 'Design', at: { heading: 'Design before code', paragraph: 1 }, alsoAt: undefined },
      { name: 'Run', at: { heading: 'How a run works', paragraph: 1 }, alsoAt: undefined },
      { name: 'Transcript', at: { heading: 'Reading an agent', paragraph: 0 }, alsoAt: undefined },
      { name: 'Question', at: { heading: 'Reading an agent', paragraph: 1 }, alsoAt: undefined },
    ]);
    // vitest imports an image as its path
    expect(String(projectOf('arc').shots?.[4].image)).toMatch(/arc-agent\.png/);
    expect(String(projectOf('arc').shots?.[5].image)).toMatch(/arc-ask\.png/);
  });

  it('places siem’s shots beside the paragraphs they show, in text order', () => {
    expect(placesOf('siem')).toEqual([
      { name: 'Statistics', at: { heading: 'What it is', paragraph: 0 }, alsoAt: undefined },
      { name: 'Anomaly', at: { heading: 'What I worked on', paragraph: 1 }, alsoAt: undefined },
      { name: 'AI review', at: { heading: 'What I worked on', paragraph: 2 }, alsoAt: undefined },
      { name: 'Assistant', at: { heading: 'What I worked on', paragraph: 3 }, alsoAt: undefined },
      { name: 'Attack graph', at: { heading: 'What I worked on', paragraph: 4 }, alsoAt: undefined },
      { name: 'MITRE', at: { heading: 'What I worked on', paragraph: 5 }, alsoAt: undefined },
      { name: 'Topology', at: { heading: 'How it works', paragraph: 0 }, alsoAt: undefined },
    ]);
    expect(String(projectOf('siem').shots?.[0].image)).toMatch(/siem-statistics\.png/);
  });

  it.each(projects.filter(p => p.shots).map(p => [p.slug, p] as const))(
    'puts every %s shot on a paragraph that exists, at most one shot per paragraph',
    (_, { sections, shots }) => {
      expect(() => placeShots(sections, shots ?? [])).not.toThrow();
    },
  );
});

describe('case page meta description', () => {
  it.each(projects.map(p => [p.slug, p] as const))(
    'gives %s whole sentences from the start of its description, short enough for search results',
    (_, { description }) => {
      const meta = metaDescription(description);
      expect(description.startsWith(meta)).toBe(true);
      expect(meta).toMatch(/\.$/);
      expect(meta.length).toBeLessThanOrEqual(SEARCH_SNIPPET_CHARS);
    },
  );
});
