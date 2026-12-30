import { describe, it, expect, beforeEach, vi } from 'vitest';
import { engine } from '../src/audio/engine';
import { useMixStore } from '../src/state/store';
import { addTrack } from '../src/actions/add_track';
import { removeTrack } from '../src/actions/remove_track';
import { undo } from '../src/actions/undo';

const add = (name, duration) => addTrack({ name, color: '#fff', buffer: { duration } });

beforeEach(() => {
  engine.stop();
  engine.clearBuffers();
  useMixStore.setState({ tracks: [], groups: [], durations: {}, past: [], future: [] });
});

describe('the length of the mix', () => {
  it('leaves out a removed track, until undo brings it back', () => {
    add('drums', 40);
    const long = add('voice', 50);
    expect(engine.duration()).toBe(50);
    removeTrack(long);
    expect(engine.duration()).toBe(40);
    undo();
    expect(engine.duration()).toBe(50);
  });

  it('keeps the position inside it', () => {
    add('drums', 40);
    const long = add('voice', 50);
    engine.seek(45);
    removeTrack(long);
    expect(engine.getPosition()).toBe(40);
  });

  it('stops playback when the position is no longer in the song', () => {
    add('drums', 40);
    const long = add('voice', 50);
    engine.offset = 45;
    engine.startedAt = 0;
    engine.ctx = { currentTime: 0 };
    engine.playing = true;
    const start = vi.spyOn(engine, 'startSources').mockImplementation(() => {});
    removeTrack(long);
    expect(start).not.toHaveBeenCalled();
    expect(engine.playing).toBe(false);
    expect(engine.getPosition()).toBe(0);
    start.mockRestore();
    engine.ctx = null;
  });
});
