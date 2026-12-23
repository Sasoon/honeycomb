import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { boardLetters } from '../src/lib/orbit';
import { bestWord, buildLexicon, dailyTargets, openingBoard } from '../src/lib/orbitSolver';

const DATE = '2027-03-10';
const lex = buildLexicon(readFileSync('public/dictionary.txt', 'utf8').split('\n').filter(Boolean));
const targets = { bronze: 100, silver: 200, gold: 300 };
const finished = (score: number, extra = {}) =>
    ({ score, strip: [3, 'pass', 5], best: 'tales', wordCount: 2, waves: 3, board: boardLetters(openingBoard(DATE)), ...extra });

// Stores the given values before the first load only, so reloads keep state
async function open(page: Page, store: Record<string, unknown> = {}) {
    await page.clock.setFixedTime(new Date(`${DATE}T12:00:00`));
    await page.addInitScript(entries => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('waxle-orbit-onboarded-v7', '1');
        for (const [key, value] of entries) localStorage.setItem(key, JSON.stringify(value));
    }, Object.entries(store));
    await page.goto('/');
}

const stored = (page: Page, key: string) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
const results = (result: unknown) => ({ 'waxle-orbit-stats-v1': { results: { [DATE]: result } } });
const dialog = (page: Page) => page.getByRole('dialog');

async function passToEnd(page: Page) {
    const pass = page.getByRole('button', { name: /Pass|End run/ });
    for (let i = 0; i < 20 && await pass.count(); i++) await pass.click();
    await expect(dialog(page)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
});

test('a finished daily shows its medal, the gap to the next and the history', async ({ page }) => {
    await open(page, results(finished(272, { targets, medal: 'silver' })));
    await expect(dialog(page)).toContainText('Silver medal· 28 pts from gold');
    await expect(dialog(page).getByRole('list', { name: 'Scores of the last 14 days' })).toContainText('Today: 272 points, silver medal');
    await expect(dialog(page).getByRole('list', { name: 'Medals won' })).toContainText('1silver');
});

test('a result saved before medals loads and gets one', async ({ page }) => {
    const solved = dailyTargets(DATE, lex);
    await open(page, results(finished(solved.bronze)));
    // The solver has to load the word list first, which takes longer on a busy machine
    await expect(dialog(page)).toContainText('Bronze medal', { timeout: 15_000 });
    await expect.poll(async () => (await stored(page, 'waxle-orbit-stats-v1')).results[DATE])
        .toMatchObject({ medal: 'bronze', targets: solved });
});

test('the review appears only after the run and survives a reload', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: /Pass|End run/ }).click();
    await page.getByRole('button', { name: 'Stats' }).click();
    await expect(dialog(page).getByText('Played', { exact: true })).toBeVisible();
    await expect(dialog(page).getByText('Words you missed')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await passToEnd(page);
    await expect(dialog(page).getByText('Words you missed')).toBeVisible();
    await page.reload();
    const first = dialog(page).getByRole('button', { name: /you passed/ }).first();
    await first.click();
    await expect(dialog(page).getByRole('img', { name: /Board on turn \d+ with [A-Z]+ highlighted/ })).toBeVisible();
    await expect(first).toHaveAttribute('aria-expanded', 'true');
});

test('undoing a turn replaces its record', async ({ page }) => {
    await open(page);
    const pass = page.getByRole('button', { name: /Pass|End run/ });
    await pass.click();
    await pass.click();
    await page.getByRole('button', { name: /Undo/ }).click();
    await page.getByRole('button', { name: /Undo/ }).click();
    await pass.click();
    expect((await stored(page, 'waxle-orbit-turns-daily-v1')).turns).toHaveLength(1);
});

test('passing a target is called out and moves the cue on', async ({ page }) => {
    const solved = dailyTargets(DATE, lex);
    const board = openingBoard(DATE);
    const word = bestWord(board, lex)!;
    await open(page, {
        'waxle-orbit-run-v12': {
            dateStr: DATE, seedStr: DATE, phase: 'storm', wavesDropped: 0, spins: 0, score: solved.bronze - 1,
            words: [], actionLog: [], letters: boardLetters(board), undoStack: [], undosUsed: 0,
        },
    });
    await expect(page.locator('aside')).toContainText(`Bronze${solved.bronze}`);
    for (const id of word.cells) await page.locator(`[data-ocell="${id}"]`).click();
    await page.getByRole('button', { name: /Submit/ }).click();
    await expect(page.locator('.orbit-praise')).toHaveText(/(Bronze|Silver|Gold) medal!/);
    await expect(page.locator('aside').getByLabel('reached')).not.toHaveCount(0);
});

test('the share text names the medal', async ({ page }) => {
    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', {
            value: (data: { text: string }) => { document.body.dataset.shared = data.text; return Promise.resolve(); },
        });
    });
    await open(page, results(finished(320, { targets, medal: 'gold' })));
    await dialog(page).getByRole('button', { name: 'Share' }).click();
    await expect(page.locator('body')).toHaveAttribute('data-shared', /🥇 Gold medal/);
});

test('practice has no medals', async ({ page }) => {
    await open(page, results(finished(120, { targets, medal: 'bronze' })));
    await dialog(page).getByRole('button', { name: 'Practice' }).click();
    await expect(page.locator('aside')).not.toContainText('Bronze');
    await passToEnd(page);
    await expect(dialog(page)).toContainText('Words you missed');
    await expect(dialog(page)).not.toContainText('No medal');
});

test('without the solver the game and results still work', async ({ page }) => {
    await page.route(/solver\.worker/, route => route.abort());
    await open(page);
    await passToEnd(page);
    await expect(dialog(page)).toContainText('The board is full');
    await expect(dialog(page)).not.toContainText('medal ');
    await expect(dialog(page).getByText('Words you missed')).toHaveCount(0);
});
