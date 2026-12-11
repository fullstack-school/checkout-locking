import { conditionalUpdate } from './conditional-update.ts';
import { forUpdate } from './for-update.ts';
import { noLock } from './no-lock.ts';
import { serializable } from './serializable.ts';
import type { Checkout } from './types.ts';
import { version } from './version.ts';

export const STRATEGIES: Record<string, Checkout> = {
  'no lock': noLock,
  'for update': forUpdate,
  'conditional update': conditionalUpdate,
  'version + retry': version,
  'serializable + retry': serializable,
};
