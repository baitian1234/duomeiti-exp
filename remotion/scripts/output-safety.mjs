import { existsSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';

function canonical(filename) {
  const absolute = path.resolve(filename);
  if (existsSync(absolute)) return realpathSync(absolute);
  const parent = path.dirname(absolute);
  return parent === absolute ? absolute : path.join(canonical(parent), path.basename(absolute));
}

export function assertSafeOutput(output, propsFile, publicDir, board) {
  const destination = canonical(output);
  const protectedFiles = [
    propsFile,
    ...(board.sources ?? []).map((s) => s.path),
    ...(board.assets ?? []).map((a) => path.resolve(publicDir, a.path)),
  ];
  for (const protectedFile of protectedFiles) {
    if (destination === canonical(protectedFile))
      throw new Error('Render output cannot overwrite source video, assets, or props');
    if (existsSync(output) && existsSync(protectedFile)) {
      const a = statSync(output),
        b = statSync(protectedFile);
      if (a.dev === b.dev && a.ino === b.ino)
        throw new Error('Render output is a hard link to protected input');
    }
  }
}
