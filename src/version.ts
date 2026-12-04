// The server reports the package version. It is read from package.json (one level above src/ and
// dist/), so a version bump cannot leave the server string behind (it said 0.3.0 at 0.22.0).
import { createRequire } from 'node:module';

export const VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;
