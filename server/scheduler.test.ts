import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { startScheduler } from './scheduler.ts';

beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-10-30T16:52:10Z') }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const clock = () => new Date().toISOString().slice(11, 19);

it('runs at once, and then on the clock until it is stopped', async () => {
  const rounds: string[] = [];
  const stop = startScheduler(async () => void rounds.push(clock()));
  await vi.advanceTimersByTimeAsync(9 * 60_000);
  stop();
  await vi.advanceTimersByTimeAsync(9 * 60_000);
  expect(rounds).toEqual(['16:52:10', '16:55:00', '17:00:00']);
});

it('goes on after a round that failed, and skips one while the last still runs', async () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const rounds: string[] = [];
  const stop = startScheduler(async () => {
    rounds.push(clock());
    if (rounds.length === 1) throw new Error('no such luck');
    await new Promise((done) => setTimeout(done, 6 * 60_000));
  });
  await vi.advanceTimersByTimeAsync(14 * 60_000);
  stop();
  expect(rounds).toEqual(['16:52:10', '16:55:00', '17:05:00']);
  expect(errors).toHaveBeenCalledOnce();
});
