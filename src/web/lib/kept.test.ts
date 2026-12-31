import { expect, it } from 'vitest';
import { keptKey, keptUrl } from './kept.ts';

const url = '/api/batches/1';

it('finds what this version kept, and nothing of another', () => {
  for (const version of [1, 2, 3]) expect(keptUrl(keptKey(url, version), version)).toBe(url);
  expect(keptUrl(keptKey(url, 1), 2)).toBeNull();
  expect(keptUrl(keptKey(url, 2), 1)).toBeNull();
});

it('still shows what was kept before there were versions', () => {
  expect(keptUrl(url)).toBe(url);
});
