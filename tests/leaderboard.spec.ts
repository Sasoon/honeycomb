import { test, expect, Page } from '@playwright/test';

const LONG = 'Wwwwwwwwwwwwwwwwwwww';
const entries = Array.from({ length: 100 }, (_, i) => ({
    rank: i + 1,
    playerName: i === 0 ? LONG : i === 2 ? 'Sam' : i === 3 ? 'sam' : `player${i}`,
    score: 1_000_000 - i * 37,
    round: 100 - (i % 90),
    totalWords: 500,
    longestWord: i === 0 ? 'electroencephalogra' : 'honeycomb',
    date: '2026-01-15',
}));

const mockBoard = (page: Page, leaderboard: typeof entries, status = 200) =>
    page.route('**/api/get-leaderboard*', route =>
        route.fulfill({ status, json: { success: status === 200, leaderboard } }));

for (const [label, width, height] of [['mobile', 360, 640], ['desktop', 1280, 800]] as const) {
    test.describe(label, () => {
        test.beforeEach(({ page }) => page.setViewportSize({ width, height }));

        test('100 rows with long names fit and mark only my row', async ({ page }) => {
            await page.addInitScript(() => localStorage.setItem('waxle-player-name', 'Sam'));
            await mockBoard(page, entries);
            await page.goto('/leaderboard');
            const rows = page.getByRole('tabpanel').getByRole('listitem');
            await expect(rows).toHaveCount(100);
            await expect(page.locator('li[aria-current]')).toHaveCount(1);
            await expect(page.locator('li[aria-current]')).toContainText('Sam');
            await expect(rows.first()).toContainText('1,000,000');
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            expect(overflow).toBeLessThanOrEqual(0);
        });

        test('empty board offers to play', async ({ page }) => {
            await mockBoard(page, []);
            await page.goto('/leaderboard');
            await expect(page.getByText('No scores yet today. Be the first.')).toBeVisible();
            await expect(page.getByRole('tabpanel').getByRole('link', { name: 'Play' })).toBeVisible();
        });
    });
}

test('shows skeleton rows, then an error that can be retried', async ({ page }) => {
    let release = () => { };
    const held = new Promise<void>(resolve => { release = resolve; });
    let fail = true;
    await page.route('**/api/get-leaderboard*', async route => {
        await held;
        await route.fulfill(fail
            ? { status: 500, json: { success: false } }
            : { json: { success: true, leaderboard: entries.slice(0, 2) } });
    });
    await page.goto('/leaderboard');
    await expect(page.getByLabel('Loading leaderboard')).toBeVisible();
    release();
    await expect(page.getByRole('alert')).toContainText("Couldn't load the leaderboard.");
    fail = false;
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('tabpanel').getByRole('listitem')).toHaveCount(2);
});

test('pins my rank while my row is off screen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addInitScript(() => localStorage.setItem('waxle-player-name', 'player44'));
    await mockBoard(page, entries.slice(0, 60));
    await page.goto('/leaderboard');
    const pin = page.getByRole('button', { name: /You: #45/ });
    await expect(pin).toBeInViewport();
    await pin.click();
    await expect(page.locator('li[aria-current]')).toBeInViewport();
    await expect(pin).toBeHidden();
});

for (const [rows, note] of [[100, 'Zed is not in the top 100.'], [3, 'No score for Zed today yet.']] as const) {
    test(`says where a known player is when they are not among ${rows} rows`, async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('waxle-player-name', 'Zed'));
        await mockBoard(page, entries.slice(0, rows));
        await page.goto('/leaderboard');
        await expect(page.getByText(note)).toBeVisible();
    });
}
