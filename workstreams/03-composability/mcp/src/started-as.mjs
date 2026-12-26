// (2026-12-26) Is the file that node was started with this module? A link to it, or to a folder above it, is: a release folder
// (`/opt/wylls/current`) often is one, and node gives the module's own address with every link resolved.
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function startedAs(moduleUrl, file = process.argv[1]) { try { return !!file && realpathSync(file) === realpathSync(fileURLToPath(moduleUrl)); } catch { return false; } }
