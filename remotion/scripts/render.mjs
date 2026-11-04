import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertSafeOutput } from './output-safety.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const value = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const propsFile = value('--props');
const output = path.resolve(value('--output', path.join(root, 'out/render.mp4')));
if (!propsFile)
  throw new Error('Usage: npm run render -- --props out/props-....json --output out/video.mp4');
const inputProps = JSON.parse(readFileSync(path.resolve(propsFile), 'utf8'));
const publicDir = path.join(root, 'public');
assertSafeOutput(output, path.resolve(propsFile), publicDir, inputProps.storyboard);
if (existsSync(output) && !args.includes('--overwrite'))
  throw new Error('Output exists; use a new path or explicitly pass --overwrite');
const realPublic = realpathSync(publicDir);
for (const asset of inputProps.storyboard?.assets ?? []) {
  const candidate = path.resolve(publicDir, asset.path);
  if (!existsSync(candidate)) throw new Error(`Missing asset: ${asset.path}`);
  const resolved = realpathSync(candidate);
  if (!resolved.startsWith(realPublic + path.sep))
    throw new Error(`Unsafe asset path: ${asset.path}`);
}
mkdirSync(path.dirname(output), { recursive: true });
const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browserExecutable =
  process.env.REMOTION_BROWSER_EXECUTABLE || (existsSync(macChrome) ? macChrome : undefined);
const serveUrl = await bundle({ entryPoint: path.join(root, 'src/index.tsx'), publicDir });
const composition = await selectComposition({
  serveUrl,
  id: inputProps.cartoon
    ? 'NewtonCartoon'
    : inputProps.production
      ? 'NewtonProduction'
      : 'VideoRemake',
  inputProps,
  browserExecutable,
});
console.log(`Rendering ${composition.durationInFrames} frames at ${composition.fps} fps`);
await renderMedia({
  serveUrl,
  composition,
  inputProps,
  codec: 'h264',
  outputLocation: output,
  browserExecutable,
  concurrency: 2,
  overwrite: args.includes('--overwrite'),
  onProgress: ({ progress }) => {
    if (Math.round(progress * 100) % 20 === 0) process.stdout.write('.');
  },
});
console.log(`\nRendered: ${output}`);
