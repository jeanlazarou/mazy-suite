import { beforeEach, describe, expect, it } from 'vitest';
import { LAYERS, loadShownLayers, regionColor, saveShownLayers } from './analysisLayers';

describe('shown layers', () => {
  beforeEach(() => localStorage.clear());

  it('starts with a couple of layers on', () => {
    expect(loadShownLayers()).toEqual(['sections', 'loudness']);
  });

  it('remembers the choice, in the panel order, even when it is none', () => {
    saveShownLayers(['key', 'tempo']);
    expect(loadShownLayers()).toEqual(['tempo', 'key']);
    saveShownLayers([]);
    expect(loadShownLayers()).toEqual([]);
  });

  it("remembers the server's layers too, whether or not it is there", () => {
    saveShownLayers(['vocals', 'tempo']);
    expect(loadShownLayers()).toEqual(['tempo', 'vocals']);
  });

  it('ignores layers it does not know and storage it cannot read', () => {
    localStorage.setItem('massembler.analysisLayers', '["lyrics","key"]');
    expect(loadShownLayers()).toEqual(['key']);
    localStorage.setItem('massembler.analysisLayers', '{oops');
    expect(loadShownLayers()).toEqual(['sections', 'loudness']);
  });
});

describe('regionColor', () => {
  const region = { start: 0, end: 1, label: 'x' };

  it('is stronger for a higher level', () => {
    const loudness = LAYERS.find((layer) => layer.id === 'loudness')!;
    expect(regionColor(loudness, { ...region, level: 0 })).toBe('#38bdf826');
    expect(regionColor(loudness, { ...region, level: 1 })).toBe('#38bdf88c');
  });

  it('gives each section letter its own colour', () => {
    const sections = LAYERS.find((layer) => layer.id === 'sections')!;
    const color = (group: number) => regionColor(sections, { ...region, level: 1, group });
    expect(color(0)).not.toBe(color(1));
    expect(color(0)).toBe(color(8));
  });
});
