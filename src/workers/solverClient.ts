// Promise client for the solver worker. Everything resolves to null when the
// solver cannot run: medals and the review are extras the game works without
import type { BoardLetters, Targets } from '../lib/orbit';
import type { Hint } from './hint';
import type { Review } from './review';
import type { SolverRequest } from './solver.worker';

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, (result: unknown) => void>();

function start(): Worker | null {
    if (worker) return worker;
    try {
        worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
    } catch {
        return null;
    }
    worker.onmessage = ({ data }: MessageEvent<{ id: number; result: unknown }>) => {
        pending.get(data.id)?.(data.result);
        pending.delete(data.id);
    };
    worker.onerror = () => {
        worker?.terminate();
        worker = null;
        pending.forEach(resolve => resolve(null));
        pending.clear();
    };
    return worker;
}

function ask<T>(request: SolverRequest): Promise<T | null> {
    const w = start();
    if (!w) return Promise.resolve(null);
    const id = nextId++;
    return new Promise(resolve => {
        pending.set(id, resolve as (result: unknown) => void);
        w.postMessage({ ...request, id });
    });
}

export const solveTargets = (seed: string) => ask<Targets>({ kind: 'targets', seed });
export const solveReview = (records: Array<string | null>) => ask<Review>({ kind: 'review', records });
export const solveHint = (letters: BoardLetters) => ask<Hint>({ kind: 'hint', letters });
