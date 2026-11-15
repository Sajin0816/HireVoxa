#!/usr/bin/env node
/**
 * GitNexus (formerly Hirevoxa) Super Admin Bootstrap & Recovery Script
 * Thin CLI entrypoint wrapping server/src/scripts/bootstrapAdmin.js
 */

import { runBootstrap } from '../src/scripts/bootstrapAdmin.js';

runBootstrap().catch((err) => {
  console.error('[Fatal Bootstrap Error]', err.message);
  process.exit(1);
});
