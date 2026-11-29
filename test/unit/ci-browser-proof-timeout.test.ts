import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const workflow = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const browserProofs = workflow.split(/^ {2}ladle-mount:\n/m)[1]?.split(/^ {2}\S/m)[0] ?? '';

const suiteTimeout = 15;

it.each(['ladle', 'mount'])('bounds the %s proof before the job can time out', (id) => {
  const suite = browserProofs
    .split(/^ {6}- /m)
    .find((step) => step.includes(`\n        id: ${id}\n`));

  expect(suite?.match(/^ {8}timeout-minutes: (\d+)$/m)?.[1]).toBe(String(suiteTimeout));
});

it('leaves time to set up the runner and collect reports outside the suite timeouts', () => {
  const jobTimeout = /^ {4}timeout-minutes: (\d+)$/m.exec(browserProofs)?.[1];

  expect(Number(jobTimeout)).toBeGreaterThan(2 * suiteTimeout);
});
