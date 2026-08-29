import test from 'node:test';
import assert from 'node:assert/strict';

import { getMissingPermissionNames } from '../src/permissions.js';

test('reports missing required guild permissions clearly', () => {
  const permissions = {
    has: (flag: bigint) => {
      const values = {
        0n: true,
        1n: false,
        2n: true,
        4n: false,
        8n: true,
      };
      return Boolean(values[flag as keyof typeof values]);
    },
  };

  const missing = getMissingPermissionNames(permissions as any);
  assert.deepEqual(missing, ['Manage Channels', 'Manage Roles']);
});
