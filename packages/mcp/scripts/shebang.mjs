// Prepends the node shebang to the built entry point and makes it executable.
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../dist/index.js', import.meta.url);
const source = readFileSync(file, 'utf8');
if (!source.startsWith('#!')) writeFileSync(file, `#!/usr/bin/env node\n${source}`);
chmodSync(file, 0o755);
