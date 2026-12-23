import { test, expect, type Page } from '@playwright/test';

// Row, then position in the row (3-4-5-4-3):
//       C  A  T
//     N  O  S  E      second row gold: the E only
//   I  R  E  D  L
const BOARD = [
    ['o0-0', 'C'], ['o0-1', 'A'], ['o0-2', 'T'],
    ['o1-0', 'N'], ['o1-1', 'O'], ['o1-2', 'S'], ['o1-3', 'E', 1],
    ['o2-0', 'I'], ['o2-1', 'R'], ['o2-2', 'E'], ['o2-3', 'D'], ['o2-4', 'L'],
];

const seed = (page: Page) => page.addInitScript(board => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    localStorage.setItem('waxle-orbit-onboarded-v7', '1');
    localStorage.setItem('waxle-orbit-run-v12', JSON.stringify({
        dateStr: today, seedStr: today, phase: 'storm', wavesDropped: 0, spins: 0, score: 0,
        words: [], actionLog: [], letters: board, undoStack: [], undosUsed: 0,
    }));
}, BOARD);

const cell = (page: Page, id: string) => page.locator(`[data-ocell="${id}"]`);
const centre = async (page: Page, id: string) => {
    const box = (await cell(page, id).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

// Selected tile ids in path order
const selection = (page: Page) => page.$$eval('[data-ocell][aria-pressed="true"]', els => els
    .map(el => ({
        id: (el as HTMLElement).dataset.ocell!,
        k: Number(el.querySelector('.orbit-tile__order')?.textContent ?? 1),
    }))
    .sort((a, b) => a.k - b.k)
    .map(t => t.id));

async function swipe(page: Page, ids: string[]) {
    const from = await centre(page, ids[0]);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (const id of ids.slice(1)) {
        const to = await centre(page, id);
        await page.mouse.move(to.x, to.y, { steps: 3 });
    }
    await page.mouse.up();
}

test.describe('desktop', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 800 });
        await seed(page);
        await page.goto('/');
        await expect(cell(page, 'o0-0')).toHaveAttribute('data-letter', 'C');
        // The key listener is attached just after the first paint
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => setTimeout(r))));
    });

    test('a swipe selects the path in order and does not submit', async ({ page }) => {
        await swipe(page, ['o0-0', 'o0-1', 'o0-2']);
        expect(await selection(page)).toEqual(['o0-0', 'o0-1', 'o0-2']);
        await expect(page.getByRole('button', { name: /Submit \+/ })).toBeEnabled();
        await expect(cell(page, 'o0-0')).toHaveAttribute('data-letter', 'C');
    });

    test('a fast swipe does not skip tiles, and swiping back removes them', async ({ page }) => {
        const from = await centre(page, 'o2-0');
        const to = await centre(page, 'o2-4');
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y);
        expect(await selection(page)).toEqual(['o2-0', 'o2-1', 'o2-2', 'o2-3', 'o2-4']);
        const back = await centre(page, 'o2-2');
        await page.mouse.move(back.x, back.y);
        await page.mouse.up();
        expect(await selection(page)).toEqual(['o2-0', 'o2-1', 'o2-2']);
    });

    test('a swipe from the newest tile carries the word on', async ({ page }) => {
        await swipe(page, ['o0-0', 'o0-1']);
        await swipe(page, ['o0-1', 'o0-2']);
        expect(await selection(page)).toEqual(['o0-0', 'o0-1', 'o0-2']);
    });

    test('tap still selects, trims and clears', async ({ page }) => {
        for (const id of ['o0-0', 'o0-1', 'o0-2']) await cell(page, id).click();
        expect(await selection(page)).toEqual(['o0-0', 'o0-1', 'o0-2']);
        await cell(page, 'o0-2').click();
        expect(await selection(page)).toEqual(['o0-0', 'o0-1']);
        await cell(page, 'o0-0').click();
        expect(await selection(page)).toEqual([]);
    });

    test('dragging the ring still spins; dragging the armed pivot traces', async ({ page }) => {
        await cell(page, 'o1-1').click();
        await expect(page.locator('.orbit-cell--ring').first()).toBeVisible();
        await swipe(page, ['o0-0', 'o0-1']);
        await expect(cell(page, 'o0-1')).toHaveAttribute('data-letter', 'C');

        await cell(page, 'o1-1').click();
        await expect(page.locator('.orbit-cell--ring').first()).toBeVisible();
        await swipe(page, ['o1-1', 'o1-2']);
        expect(await selection(page)).toEqual(['o1-1', 'o1-2']);
    });

    test('tapping the armed pivot still locks a previewed spin', async ({ page }) => {
        await cell(page, 'o1-1').click();
        await expect(page.locator('.orbit-cell--ring').first()).toBeVisible();
        await page.keyboard.press('ArrowRight');
        await cell(page, 'o1-1').click();
        await expect(cell(page, 'o0-1')).toHaveAttribute('data-letter', 'C');
    });

    test('typing selects a path, preferring gold, and Q and E type', async ({ page }) => {
        await page.keyboard.type('se');
        // Two E tiles touch the S: the gold one wins
        expect(await selection(page)).toEqual(['o1-2', 'o1-3']);
        await page.keyboard.press('Escape');
        await page.keyboard.type('e');
        await expect(page.locator('.orbit-cell--ring').first()).toBeVisible();
        await page.keyboard.type('r');
        // The gold E does not touch R, so the word re-routes to the other E
        expect(await selection(page)).toEqual(['o2-2', 'o2-1']);
        await page.keyboard.type('z');
        expect(await selection(page)).toEqual(['o2-2', 'o2-1']);
        await page.keyboard.press('Backspace');
        expect(await selection(page)).toEqual(['o2-2']);
    });

    test('Enter on a typed non-word never presses the last-clicked button', async ({ page }) => {
        await page.getByRole('button', { name: /Pass|End run/ }).focus();
        await page.keyboard.type('ca');
        await page.keyboard.press('Enter');
        expect(await selection(page)).toEqual(['o0-0', 'o0-1']);
    });

    test('typing extends a tapped selection, then Enter submits', async ({ page }) => {
        await cell(page, 'o0-0').click();
        await page.keyboard.type('at');
        expect(await selection(page)).toEqual(['o0-0', 'o0-1', 'o0-2']);
        await expect(page.getByRole('button', { name: /Submit \+/ })).toBeEnabled();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('complementary').getByText('CAT')).toBeVisible();
    });
});

test.describe('touch', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test.beforeEach(async ({ page }) => {
        await seed(page);
        await page.goto('/');
        await expect(cell(page, 'o0-0')).toHaveAttribute('data-letter', 'C');
    });

    test('a finger swipe selects without submitting, and taps still work', async ({ page }) => {
        const cdp = await page.context().newCDPSession(page);
        const points = [];
        for (const id of ['o0-0', 'o1-1', 'o1-2', 'o1-3']) points.push(await centre(page, id));
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [points[0]] });
        for (let i = 1; i < points.length; i++) {
            for (let s = 1; s <= 4; s++) {
                const x = points[i - 1].x + (points[i].x - points[i - 1].x) * s / 4;
                const y = points[i - 1].y + (points[i].y - points[i - 1].y) * s / 4;
                await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
            }
        }
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await expect.poll(() => selection(page)).toEqual(['o0-0', 'o1-1', 'o1-2', 'o1-3']);
        await cell(page, 'o1-3').tap();
        expect(await selection(page)).toEqual(['o0-0', 'o1-1', 'o1-2']);
    });
});
