import { test, expect, Page } from '@playwright/test';

const lesson = (page: Page) => page.getByRole('dialog', { name: 'How to play' });
const cell = (page: Page, id: string) => page.locator(`[data-tcell="${id}"]`);
const tap = async (page: Page, ids: string[]) => {
    for (const id of ids) await cell(page, id).click();
};
const centre = async (page: Page, id: string) => {
    const r = (await cell(page, id).boundingBox())!;
    return [r.x + r.width / 2, r.y + r.height / 2] as const;
};
const submit = (page: Page) => lesson(page).getByRole('button', { name: 'Submit' }).click();

const floodStep = async (page: Page) => {
    await page.getByRole('button', { name: 'Drop them' }).click();
    await expect(page.locator('[data-tcell]:not([data-letter=""])')).toHaveCount(9);
    await page.getByRole('button', { name: 'Next', exact: true }).click();
};

test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/');
});

test('the lesson can be completed by tapping', async ({ page }) => {
    await cell(page, 'c1').click();
    await expect(lesson(page)).toContainText('Start with C.');
    await tap(page, ['b1', 'c1', 'b2']);
    await submit(page);

    await floodStep(page);

    await tap(page, ['b1']);
    await page.getByRole('button', { name: 'Turn' }).click();
    await expect(lesson(page)).toContainText('Now spell SPIN');
    await tap(page, ['c2', 'b2', 'b1', 'c0']);
    await submit(page);

    await page.getByRole('button', { name: "Play today's daily" }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('[data-ocell]').first()).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the lesson can be completed by swiping and dragging', async ({ page }) => {
    const swipe = async (ids: string[]) => {
        await page.mouse.move(...await centre(page, ids[0]));
        await page.mouse.down();
        for (const id of ids.slice(1)) await page.mouse.move(...await centre(page, id), { steps: 6 });
        await page.mouse.up();
    };
    await swipe(['b1', 'c1', 'b2']);
    await submit(page);
    await floodStep(page);

    await tap(page, ['b1']);
    // one step clockwise: from the upper-right neighbour to the right-hand one
    await swipe(['a1', 'b2']);
    await expect(lesson(page)).toContainText('Now spell SPIN');
    await swipe(['c2', 'b2', 'b1', 'c0']);
    await submit(page);
    await expect(page.getByRole('button', { name: "Play today's daily" })).toBeVisible();
});

test('the lesson can be completed by keyboard', async ({ page }) => {
    const press = async (id: string) => {
        await cell(page, id).focus();
        await page.keyboard.press('Enter');
    };
    for (const id of ['b1', 'c1', 'b2']) await press(id);
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Drop them' }).press('Enter');
    await page.getByRole('button', { name: 'Next', exact: true }).press('Enter');
    await press('b1');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(lesson(page)).toContainText('Now spell SPIN');
    for (const id of ['c2', 'b2', 'b1', 'c0']) await press(id);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: "Play today's daily" })).toBeVisible();
});

test('skipping goes straight to the game and stays skipped', async ({ page }) => {
    await page.getByRole('button', { name: 'Skip lesson' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('[data-ocell]').first()).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the rules card fits a small phone and replays the lesson', async ({ page }) => {
    await page.getByRole('button', { name: 'Skip lesson' }).click();
    await page.getByRole('button', { name: 'How to play' }).click();
    const card = lesson(page);
    await expect(card.getByRole('listitem')).toHaveCount(5);
    await expect(card.getByRole('button', { name: "Let's go" })).toBeInViewport({ ratio: 1 });
    await expect(card.getByRole('button', { name: 'Replay the lesson' })).toBeInViewport({ ratio: 1 });
    expect(await card.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
    await card.getByRole('button', { name: 'Replay the lesson' }).click();
    await expect(page.getByRole('button', { name: 'Skip lesson' })).toBeVisible();
});

test.describe('touch', () => {
    test.use({ hasTouch: true, isMobile: true });

    test('the first tap on Submit counts right after a finger swipe', async ({ page }) => {
        const cdp = await page.context().newCDPSession(page);
        const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: readonly [number, number]) =>
            cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [{ x: point[0], y: point[1] }] : [] });
        const points = [];
        for (const id of ['b1', 'c1', 'b2']) points.push(await centre(page, id));
        await send('touchStart', points[0]);
        for (let i = 1; i < points.length; i++) {
            for (let s = 1; s <= 3; s++) {
                const [from, to] = [points[i - 1], points[i]];
                await send('touchMove', [from[0] + (to[0] - from[0]) * s / 3, from[1] + (to[1] - from[1]) * s / 3]);
            }
        }
        await send('touchEnd');
        await lesson(page).getByRole('button', { name: 'Submit' }).tap();
        await expect(page.getByRole('button', { name: 'Drop them' })).toBeVisible();
    });
});
