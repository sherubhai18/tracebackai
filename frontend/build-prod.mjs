import process from 'node:process';
import { build } from 'vite';

// Force production mode and NODE_ENV so React bundles its lean production runtime
// even if a hosting environment sets NODE_ENV=development.
process.env.NODE_ENV = 'production';
await build({ mode: 'production' });
