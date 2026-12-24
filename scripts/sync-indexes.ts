// Create / update all MongoDB indexes:  npm run db:indexes
import { run } from './_shared';
import { syncAllIndexes } from './sync-indexes-lib';

void run('db:indexes', syncAllIndexes);
