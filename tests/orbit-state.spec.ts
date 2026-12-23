import { test, expect, type Page } from '@playwright/test';

const STATS = 'waxle-orbit-stats-v1';
const pass = (page: Page) => page.getByRole('button', { name: /Pass|End run/ });
const results = (page: Page) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? '{"results":{}}').results, STATS);
const onboard = (page: Page) => page.addInitScript(() => localStorage.setItem('waxle-orbit-onboarded-v7', '1'));

async function openAt(page: Page, time: string) {
    await onboard(page);
    await page.clock.install({ time: new Date(time) });
    await page.goto('/');
    await expect(pass(page)).toBeVisible();
}

async function finish(page: Page) {
    for (let i = 0; i < 30 && await pass(page).count(); i++) await pass(page).click();
    await expect.poll(async () => Object.keys(await results(page)).length).toBeGreaterThan(0);
}

test('a finished daily left open past midnight is not recorded as the new day', async ({ page }) => {
    await openAt(page, '2027-03-10T23:58:00');
    await finish(page);
    await page.clock.fastForward('05:00');
    await expect(pass(page)).toBeVisible();
    expect(Object.keys(await results(page))).toEqual(['2027-03-10']);
});

test('an unfinished daily survives midnight and a reload, and counts for its own day', async ({ page }) => {
    await openAt(page, '2027-03-10T23:58:00');
    await pass(page).click();
    await page.clock.fastForward('05:00');
    await page.reload();
    await expect(page.getByRole('button', { name: '#274 open' })).toHaveAttribute('aria-pressed', 'true');
    // Today's board and back, losing neither
    await page.getByRole('tab', { name: 'Daily #275' }).click();
    await pass(page).click();
    await page.getByRole('button', { name: '#274 open' }).click();
    await expect(page.getByRole('button', { name: 'Undo (3 left)' })).toBeEnabled();
    await finish(page);
    expect(Object.keys(await results(page))).toEqual(['2027-03-10']);
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Daily #275' }).click();
    await expect(page.getByRole('button', { name: 'Undo (3 left)' })).toBeEnabled();
});

test('a second tab never replaces a finished daily and shows its result', async ({ page, context }) => {
    await openAt(page, '2027-03-10T12:00:00');
    const other = await context.newPage();
    await openAt(other, '2027-03-10T12:00:00');
    await pass(page).click();
    // The other tab follows the run, then finishes it
    await expect(other.getByRole('button', { name: 'Undo (3 left)' })).toBeEnabled();
    await finish(other);
    await expect(pass(page)).toHaveCount(0);
    await page.evaluate(k => {
        const s = JSON.parse(localStorage.getItem(k)!);
        s.results['2027-01-01'] = { score: 9, strip: [], best: '', wordCount: 0, waves: 1 };
        localStorage.setItem(k, JSON.stringify(s));
    }, STATS);
    await other.reload();
    expect(Object.keys(await results(other)).sort()).toEqual(['2027-01-01', '2027-03-10']);
});

test('a past run is resumed on load only the day it was played', async ({ page }) => {
    await openAt(page, '2027-03-10T12:00:00');
    await page.getByRole('button', { name: 'Stats' }).click();
    await page.getByRole('button', { name: 'Play a missed day' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /#270/ }).click();
    await pass(page).click();
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Daily #270 · past day' })).toBeVisible();
    await page.clock.setSystemTime(new Date('2027-03-11T12:00:00'));
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Daily #275' })).toHaveAttribute('aria-selected', 'true');
});

test('Enter does not repeat a clicked button, but presses a focused one', async ({ page }) => {
    await openAt(page, '2027-03-10T12:00:00');
    await pass(page).click();
    await page.keyboard.press('Enter');
    const strip = () => page.evaluate(() => JSON.parse(localStorage.getItem('waxle-orbit-run-v12')!).actionLog.length);
    expect(await strip()).toBe(1);
    await pass(page).focus();
    await page.keyboard.press('Enter');
    await expect.poll(strip).toBe(2);
});

// Every row but the middle one is full at the top, so no tile can get in
const BLOCKED = ['o0-0', 'o0-1', 'o0-2'].map(id => [id, 'Q']);

async function openRun(page: Page, key: string, extra = {}) {
    await onboard(page);
    await page.clock.setFixedTime(new Date('2027-03-10T12:00:00'));
    await page.addInitScript(([k, value]) => localStorage.setItem(k, value), [key, JSON.stringify({
        dateStr: '2027-03-10', seedStr: '2027-03-10', phase: 'storm', wavesDropped: 0, spins: 0, score: 0,
        words: [], actionLog: [], letters: BLOCKED, undoStack: [], undosUsed: 0, ...extra,
    })]);
    await page.goto('/');
}

test('ending the run by passing takes a second tap', async ({ page }) => {
    await openRun(page, 'waxle-orbit-run-v12');
    await page.getByRole('button', { name: 'End run' }).click();
    await expect(page.getByText('The board is full')).toHaveCount(0);
    await page.getByRole('button', { name: 'Sure? End run' }).click();
    await expect(page.getByRole('button', { name: 'Results' })).toBeVisible();
});

test('a practice run with a turn played needs a second tap to restart', async ({ page }) => {
    await openRun(page, 'waxle-orbit-practice-v3', { actionLog: ['pass'] });
    await page.getByRole('tab', { name: 'Practice' }).click();
    await page.getByRole('button', { name: 'New practice game' }).click();
    await expect(page.locator('[data-ocell="o0-0"]')).toHaveAttribute('data-letter', 'Q');
    await page.getByRole('button', { name: 'Confirm new practice game' }).click();
    await expect(page.locator('[data-ocell="o0-0"]')).not.toHaveAttribute('data-letter', 'Q');
});

test('a missing word list is named and can be retried', async ({ page }) => {
    let fail = true;
    await page.route('**/dictionary.txt', route => (fail ? route.abort() : route.continue()));
    await openRun(page, 'waxle-orbit-run-v12', { letters: [['o0-0', 'C'], ['o0-1', 'A'], ['o0-2', 'T']] });
    await expect(page.locator('[data-ocell="o0-0"]')).toHaveAttribute('data-letter', 'C');
    await page.keyboard.type('cat');
    await expect(page.getByText("Word list didn't load")).toBeVisible();
    fail = false;
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('button', { name: /Submit \+/ })).toBeEnabled();
});

test('a full storage is said once', async ({ page }) => {
    await onboard(page);
    await page.addInitScript(() => {
        Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); };
    });
    await page.goto('/');
    await expect(page.getByText("Progress can't be saved in this browser.")).toHaveCount(1);
});

const saved = (page: Page, key: string) => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

test('an untouched daily left open past midnight leaves no trace', async ({ page }) => {
    await openAt(page, '2027-03-10T23:58:00');
    await page.clock.fastForward('05:00');
    await expect(page.getByRole('tab', { name: 'Daily #275' })).toBeVisible();
    await expect.poll(async () => (await saved(page, 'waxle-orbit-run-v12'))?.seedStr).toBe('2027-03-11');
    expect(await saved(page, 'waxle-orbit-late-v1')).toBeNull();
    await page.clock.setSystemTime(new Date('2027-03-13T12:00:00'));
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Daily #277' })).toBeVisible();
    expect(await results(page)).toEqual({});
});

test('two open days in a row are both kept', async ({ page }) => {
    const run = (date: string, score: number) => JSON.stringify({
        dateStr: date, seedStr: date, phase: 'storm', wavesDropped: 1, spins: 0, score,
        words: ['cat'], actionLog: [3], letters: [['o4-0', 'C']], undoStack: [], undosUsed: 0,
    });
    await page.addInitScript(([late, daily]) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('waxle-orbit-late-v1', late);
        localStorage.setItem('waxle-orbit-run-v12', daily);
    }, [run('2027-03-09', 11), run('2027-03-10', 22)]);
    await openAt(page, '2027-03-11T12:00:00');
    await expect(page.getByRole('button', { name: '#274 open' })).toBeVisible();
    expect((await results(page))['2027-03-09']).toMatchObject({ score: 11 });
    expect(await saved(page, 'waxle-orbit-late-v1')).toMatchObject({ seedStr: '2027-03-10', score: 22 });
});

test('a day still open is not offered as missed after midnight in practice', async ({ page }) => {
    await openAt(page, '2027-03-10T23:58:00');
    await pass(page).click();
    await page.getByRole('tab', { name: 'Practice' }).click();
    await page.clock.fastForward('05:00');
    await expect(page.getByRole('button', { name: '#274 open' })).toBeVisible();
    await page.getByRole('button', { name: 'Stats' }).click();
    await page.getByRole('button', { name: 'Play a missed day' }).click();
    await expect(page.getByRole('dialog').getByRole('button', { name: /#273/ })).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('button', { name: /#274/ })).toHaveCount(0);
});
