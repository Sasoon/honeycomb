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
