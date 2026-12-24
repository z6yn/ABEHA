/**
 * ABEHA — Database Seed Entrypoint
 *
 * Invokes the local synthetic integration seed pipeline.
 * Strictly local development only.
 */

import { seedLocalIntegration } from './seed_local_integration';

seedLocalIntegration({ verbose: true })
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('[seed] Fatal error:', err.message || err);
    process.exit(1);
  });
