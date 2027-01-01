// Use the same whole-file and bookmark checks for both QA runtimes.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export function verifyLegacySearch(raw) {
  return execFileSync('python3',[fileURLToPath(new URL('../../scripts/_january_legacy.py',import.meta.url))],
    {input:raw, maxBuffer:4*1024*1024});
}
