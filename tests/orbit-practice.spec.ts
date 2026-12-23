import { test, expect, type Page } from '@playwright/test';

const DATE = '2027-03-10';

// Row, then position in the row (3-4-5-4-3):
//       C  A  T
//     N  O  S  E
//   I  R  E  D  L
const BOARD = [
    ['o0-0', 'C'], ['o0-1', 'A'], ['o0-2', 'T'],
    ['o1-0', 'N'], ['o1-1', 'O'], ['o1-2', 'S'], ['o1-3', 'E', 1],
    ['o2-0', 'I'], ['o2-1', 'R'], ['o2-2', 'E'], ['o2-3', 'D'], ['o2-4', 'L'],
];

const run = (letters: unknown[], extra = {}) => ({
    dateStr: DATE, seedStr: DATE, phase: 'storm', wavesDropped: 0, spins: 0, score: 0,
    words: [], actionLog: [], letters, undoStack: [], undosUsed: 0, ...extra,
});

// Stores the given values before the first load only, so reloads keep state
async function open(page: Page, store: Record<string, unknown> = {}) {
    await page.clock.setFixedTime(new Date(`${DATE}T12:00:00`));
    await page.addInitScript(entries => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('waxle-orbit-onboarded-v7', '1');
        for (const [key, value] of entries) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    }, Object.entries(store));
    await page.goto('/');
}

const cell = (page: Page, id: string) => page.locator(`[data-ocell="${id}"]`);

test('a pressed tile lights at once, without selecting or moving anything', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, { 'waxle-orbit-run-v12': run(BOARD) });
    await expect(cell(page, 'o0-0')).toHaveAttribute('data-letter', 'C');
    const before = (await cell(page, 'o0-0').boundingBox())!;
    await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
    await page.mouse.down();
    await expect(cell(page, 'o0-0')).toHaveClass(/orbit-cell--press/);
    await expect(cell(page, 'o0-0')).toHaveAttribute('aria-pressed', 'false');
    expect(await cell(page, 'o0-0').boundingBox()).toEqual(before);
    // Released away from the board
    await page.mouse.move(5, 300);
    await page.mouse.up();
    await expect(page.locator('.orbit-cell--press')).toHaveCount(0);
});

// The wave schedule gives 3 to 6 chips, extra spins the 7th and 8th
for (const width of [360, 390]) {
    for (const size of [3, 4, 5, 6, 7, 8]) {
        test(`${size} next chips sit on one row at ${width}px`, async ({ page }) => {
            await page.setViewportSize({ width, height: 700 });
            const wavesDropped = size < 6 ? (size - 3) * 4 : 12;
            await open(page, {
                'waxle-orbit-run-v12': run(BOARD, { wavesDropped, spins: size > 6 ? size - 5 : 0, score: 8888 }),
                'waxle-orbit-stats-v1': { results: {} },
            });
            await page.evaluate(() => document.fonts.ready);
            const header = page.getByRole('button', { name: /Show words found/ });
            await expect(header).toContainText(/(bronze|silver|gold) /);
            const chips = header.locator('.anim-chip-in');
            await expect(chips).toHaveCount(size);
            await page.waitForTimeout(700);
            const boxes = await chips.evaluateAll(els => els.map(e => e.getBoundingClientRect().toJSON()));
            expect(new Set(boxes.map(b => Math.round(b.y))).size).toBe(1);
            for (const b of boxes) expect(b.width).toBeGreaterThanOrEqual(17);
            const [left, next, right] = await header.locator(':scope > div').evaluateAll(els =>
                els.map(e => e.getBoundingClientRect().toJSON()));
            const box = (await header.locator('[data-next]').boundingBox())!;
            expect(box.x).toBeGreaterThanOrEqual(left.right);
            expect(box.x + box.width).toBeLessThanOrEqual(right.left);
            expect(boxes[0].left).toBeGreaterThanOrEqual(next.left);
            expect(boxes[boxes.length - 1].right).toBeLessThanOrEqual(next.right);
            expect(right.right).toBeLessThanOrEqual(width);
        });
    }
}

const practice = (letters: unknown[], extra = {}) => ({
    'waxle-orbit-practice-v3': run(letters, { dateStr: undefined, seedStr: 'practice-1', ...extra }),
    'waxle-orbit-mode': 'practice',
    // Practice is only the opening mode once today's daily is done
    'waxle-orbit-stats-v1': { results: { [DATE]: { score: 10, strip: [3], best: 'cat', wordCount: 1, waves: 1 } } },
});
const hintButton = (page: Page) => page.getByRole('button', { name: 'Hint' });
const selectedLetters = (page: Page) => page.$$eval('[data-ocell][aria-pressed="true"]', els => els
    .map(e => [(e as HTMLElement).dataset.letter!, Number(e.querySelector('.orbit-tile__order')?.textContent)] as const)
    .sort((a, b) => a[1] - b[1]).map(t => t[0]).join(''));

test('the hint points at a word, then selects it, and the result counts hints', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await open(page, practice(BOARD));
    await page.keyboard.press('Escape');
    const box = (await hintButton(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
    const submit = (await page.getByRole('button', { name: /Submit/ }).boundingBox())!;
    expect(submit.x + submit.width).toBeLessThanOrEqual(360);

    await hintButton(page).click();
    const said = page.getByText(/\d letters, starts here/);
    await expect(said).toBeVisible();
    const length = Number((await said.textContent())![0]);
    expect(length).toBeLessThanOrEqual(6);
    await expect(page.locator('.orbit-cell--hint')).toHaveCount(1);
    const first = await page.locator('.orbit-cell--hint').getAttribute('data-letter');

    await hintButton(page).click();
    const word = await selectedLetters(page);
    expect(word).toHaveLength(length);
    expect(word[0]).toBe(first);
    await expect(page.getByRole('button', { name: /Submit \+/ })).toBeEnabled();

    const pass = page.getByRole('button', { name: /Pass/ });
    for (let i = 0; i < 20 && await pass.count(); i++) await pass.click();
    await expect(page.getByRole('dialog')).toContainText('2 hints');
});

test('the daily has no hint, and a new board drops the old one', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, {
        'waxle-orbit-run-v12': run(BOARD),
        'waxle-orbit-practice-v3': run([['o4-0', 'C'], ['o4-1', 'A'], ['o4-2', 'T']], { seedStr: 'practice-1' }),
    });
    await expect(cell(page, 'o0-0')).toHaveAttribute('data-letter', 'C');
    await expect(hintButton(page)).toHaveCount(0);
    await page.getByRole('tab', { name: 'Practice' }).click();
    await expect(cell(page, 'o0-0')).toHaveAttribute('data-letter', '');
    await hintButton(page).click();
    await expect(page.locator('.orbit-cell--hint')).toHaveCount(1);
    await page.getByRole('button', { name: /Pass/ }).click();
    await expect(page.locator('.orbit-cell--hint')).toHaveCount(0);
    await expect(page.getByText(/starts here/)).toHaveCount(0);
});

test('a hint that arrives after the board changed is dropped', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.context().route('**/dictionary.txt', async route => { await held; await route.continue(); });
    // Room above, so passing does not end the run
    await open(page, practice([['o4-0', 'C'], ['o4-1', 'A'], ['o4-2', 'T']]));
    await page.keyboard.press('Escape');
    await hintButton(page).click();
    await page.getByRole('button', { name: /Pass/ }).click();
    release();
    await expect(hintButton(page)).toBeEnabled({ timeout: 15_000 });
    await expect(page.locator('.orbit-cell--hint')).toHaveCount(0);
});

test('with no word on the board the hint says what to do', async ({ page }) => {
    await open(page, practice([['o2-0', 'Q'], ['o2-1', 'Q'], ['o2-2', 'Q']]));
    await page.keyboard.press('Escape');
    await hintButton(page).click();
    await expect(page.getByText('No word here. Try a spin or a pass')).toBeVisible();
});

test('when only a spin makes a word the hint names the tile to spin around', async ({ page }) => {
    await open(page, practice([['o3-1', 'C'], ['o4-0', 'A'], ['o4-1', 'X'], ['o4-2', 'T']]));
    await page.keyboard.press('Escape');
    await hintButton(page).click();
    await expect(page.getByText(/No word yet\. Spin around the [ACTX]/)).toBeVisible();
    await expect(page.locator('.orbit-cell--hint')).toHaveCount(1);
});
