// What keeps this folder the same in every app: it needs nothing outside itself.
import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

it('imports only its own files and packages, and the server and the phone stay apart', () => {
  const root = import.meta.dirname;
  const files = (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
  expect(files.length).toBeGreaterThan(20);
  const strays = files.flatMap((f) =>
    [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(/(?:from|import)\s*\(?\s*'([.@][^']*)'/g)]
      .map((m) => m[1]!)
      .filter((to) => (to.startsWith('.') ? path.dirname(path.join(f, '..', to)) !== path.dirname(f) : to.startsWith('@/')))
      .map((to) => `${f} → ${to}`),
  );
  expect(strays).toEqual([]);
});
