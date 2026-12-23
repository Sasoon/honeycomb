import { test, expect, type Page } from '@playwright/test';

const SIZES = [[360, 640], [390, 844], [844, 390], [640, 360]];
// Four digit day numbers
const TODAY = '2029-06-10';
const YESTERDAY = '2029-06-09';

// QUIZ along the top, three of them gold, so Submit shows a three digit score
const QUIZ = [['o0-0', 'Q', 1], ['o0-1', 'U', 1], ['o0-2', 'I', 1], ['o1-3', 'Z'], ['o2-4', 'E'], ['o3-3', 'A']];

const run = (over: Record<string, unknown>) => ({
    seedStr: TODAY, dateStr: TODAY, phase: 'storm', wavesDropped: 0, spins: 0, score: 0,
    words: [], actionLog: ['pass'], letters: QUIZ, undoStack: [], undosUsed: 0, ...over,
});
const late = run({ seedStr: YESTERDAY, dateStr: YESTERDAY });

type State = {
    name: string;
    store: Record<string, unknown>;
    practice?: boolean;
    past?: boolean;
    arm?: ('word' | 'pass' | 'restart')[];
};

const daily = { 'waxle-orbit-run-v12': run({}) };
const practice = { 'waxle-orbit-practice-v3': run({ seedStr: 'practice-1', dateStr: undefined }) };

const STATES: State[] = [
    { name: 'daily, won’t fit, word ready', store: daily, arm: ['word'] },
    { name: 'daily, confirming the end', store: daily, arm: ['word', 'pass'] },
    { name: 'practice with open day, word ready', store: { ...practice, 'waxle-orbit-late-v1': late }, practice: true, arm: ['word'] },
    { name: 'practice with open day, confirming the end', store: { ...practice, 'waxle-orbit-late-v1': late }, practice: true, arm: ['word', 'pass'] },
    { name: 'practice with open day, confirming restart', store: { ...practice, 'waxle-orbit-late-v1': late }, practice: true, arm: ['restart'] },
    { name: 'daily with open day', store: { ...daily, 'waxle-orbit-late-v1': late } },
    { name: 'past day', store: {}, past: true },
    { name: 'wave 24', store: { 'waxle-orbit-run-v12': run({ wavesDropped: 24 }) } },
];

async function open(page: Page, state: State) {
    await page.clock.install({ time: new Date(`${TODAY}T12:00:00`) });
    await page.addInitScript(store => {
        localStorage.setItem('waxle-orbit-onboarded-v7', '1');
        for (const [k, v] of Object.entries(store)) localStorage.setItem(k, JSON.stringify(v));
    }, state.store);
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Stats' })).toBeVisible();
    if (state.past) {
        await page.getByRole('button', { name: 'Stats' }).click();
        await page.getByRole('button', { name: 'Play a missed day' }).click();
        await page.getByRole('dialog').getByRole('button', { name: /#\d/ }).first().click();
        await expect(page.getByRole('tab', { name: /past day/ })).toBeVisible();
    }
    if (state.practice) await page.getByRole('tab', { name: 'Practice' }).click();
    for (const step of state.arm ?? []) {
        if (step === 'word') {
            for (const id of ['o0-0', 'o0-1', 'o0-2', 'o1-3']) await page.locator(`[data-ocell="${id}"]`).click();
            await expect(page.getByRole('button', { name: /Submit \+\d{3}/ })).toBeEnabled();
        } else if (step === 'pass') {
            await page.getByRole('button', { name: 'End run' }).click();
            await expect(page.getByRole('button', { name: 'Sure? End run' })).toBeVisible();
        } else {
            await page.getByRole('button', { name: 'New practice game' }).click();
            await expect(page.getByRole('button', { name: 'Confirm new practice game' })).toBeVisible();
        }
    }
}

// Controls past an edge, overlapping, or wrapping their label; thinnest NEXT chip
const faults = (page: Page) => page.evaluate(() => {
    const shown = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const els = [...document.querySelectorAll('.orbit-tools button, .orbit-actions button, .orbit-side button')].filter(shown);
    const label = (el: Element) => el.getAttribute('aria-label') ?? el.textContent;
    const boxes = els.map(el => ({ name: label(el), r: el.getBoundingClientRect(), el }));
    const out: string[] = [];
    boxes.forEach(({ name, r, el }, i) => {
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`off screen: ${name}`);
        if (el.scrollWidth > el.clientWidth + 1) out.push(`label spills: ${name}`);
        if (el.closest('[role="tablist"]') && r.height > 30) out.push(`wraps: ${name}`);
        for (const other of boxes.slice(i + 1)) {
            const o = other.r;
            if (Math.min(r.right, o.right) - Math.max(r.left, o.left) > 0.5 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 0.5) {
                out.push(`overlap: ${name} / ${other.name}`);
            }
        }
    });
    if (document.querySelector('main')!.scrollWidth > innerWidth) out.push('page scrolls sideways');
    for (const chip of [...document.querySelectorAll('[data-next] .anim-chip-in')].filter(shown)) {
        const { width } = chip.getBoundingClientRect();
        // offsetWidth ignores the pop-in scale
        if ((chip as HTMLElement).offsetWidth < 18) out.push(`chip ${width.toFixed(0)}px`);
    }
    return out;
});

for (const [width, height] of SIZES) {
    for (const state of STATES) {
        test(`${width}x${height}: ${state.name}`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await open(page, state);
            expect(await faults(page)).toEqual([]);
        });
    }
}

test('How to play has no sideways scroll in phone landscape', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/how-to-play');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const wide = await page.evaluate(() => [...document.querySelectorAll('html, body, main, .app-height, .page-container')]
        .filter(el => el.scrollWidth > innerWidth).map(el => `${el.tagName} ${el.scrollWidth}`));
    expect(wide).toEqual([]);
});
