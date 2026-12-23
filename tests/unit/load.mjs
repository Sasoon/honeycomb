// Bundles the TypeScript game modules so plain node can import them
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../../', import.meta.url);

export async function loadTs(entry) {
    const result = await build({
        stdin: { contents: entry, resolveDir: fileURLToPath(root), loader: 'ts' },
        bundle: true,
        format: 'esm',
        write: false,
    });
    return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
}

export const loadGame = () =>
    loadTs(`export * from './src/lib/orbit'; export * from './src/lib/orbitSolver'; export * from './src/lib/seededRNG';`);

export const dictionaryWords = () =>
    readFileSync(new URL('public/dictionary.txt', root), 'utf8').split('\n').filter(Boolean);
