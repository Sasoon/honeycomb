import { test, expect } from '@playwright/test';

for (const [width, height] of [[844, 390], [640, 360], [640, 400]]) {
    test(`board and controls fit without scroll at ${width}x${height}`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.goto('/');
        await page.getByRole('button', { name: 'Skip lesson' }).click();
        const tile = page.locator('[data-ocell][data-letter]:not([data-letter=""])').first();
        await expect(tile).toBeVisible();
        for (const name of ['Pass', 'Submit', /Undo/, 'How to play', 'Stats']) {
            await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 0.99 });
        }
        for (const cell of await page.locator('[data-ocell]').all()) {
            await expect(cell).toBeInViewport({ ratio: 0.99 });
        }
        expect((await tile.boundingBox())!.width).toBeGreaterThan(55);
        const overflow = await page.evaluate(() => [...document.querySelectorAll('html, body, main, .app-height')]
            .some(el => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1));
        expect(overflow).toBe(false);
    });
}

test('focus stays in the stats dialog, which shows the targets', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Skip lesson' }).click();
    const opener = page.getByRole('button', { name: 'Stats' });
    await opener.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Back to the game' })).toBeVisible();
    await expect(dialog.getByRole('list', { name: 'Medal targets' }).getByRole('listitem')).toHaveCount(3);
    for (const key of ['Tab', 'Shift+Tab']) {
        for (let i = 0; i < 12; i++) {
            await page.keyboard.press(key);
            expect(await dialog.evaluate(el => el.contains(document.activeElement))).toBe(true);
        }
    }
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
});
