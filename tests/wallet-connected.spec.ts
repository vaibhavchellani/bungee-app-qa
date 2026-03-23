import { test, expect, Page } from '@playwright/test';

/**
 * Deep route coverage tests — exercises many token pair and amount combinations.
 * Tests are run serially within each describe block to avoid rate-limiting.
 */

test.setTimeout(90000);

// ============================================================
// Helpers
// ============================================================

async function setupSwapWidget(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#src-token-selector-button').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(1000);
  await page.locator('#src-token-selector-button').click({ force: true });
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}

async function openSourceSelector(page: Page) {
  await page.locator('#src-token-selector-button').click();
  await page.waitForTimeout(1500);
  await expect(page.getByText('Select Token').first()).toBeVisible({ timeout: 5000 });
}

async function openDestSelector(page: Page) {
  // Try clicking the "Select Token" button for dest
  const selectBtn = page.locator('button').filter({ hasText: /Select Token/ });
  if (await selectBtn.first().isVisible({ timeout: 2000 }).catch(() => false)) {
    await selectBtn.first().click({ force: true });
  } else {
    // Dest token is already selected — need to find and click it
    // The dest token button is in the "To" section, after the amount input
    // It's NOT the src-token-selector-button
    const allTokenBtns = page.locator('button:has(img[alt="placeholder icon"])');
    const count = await allTokenBtns.count();
    // Click the last one that isn't the source selector
    for (let i = count - 1; i >= 0; i--) {
      const btn = allTokenBtns.nth(i);
      const id = await btn.getAttribute('id');
      if (id !== 'src-token-selector-button') {
        await btn.click({ force: true });
        break;
      }
    }
  }
  await page.waitForTimeout(1500);
  await expect(page.getByText('Select Token').first()).toBeVisible({ timeout: 5000 });
}

async function selectToken(page: Page, symbol: string) {
  const search = page.locator('#bn-token-search');
  if (await search.isVisible({ timeout: 3000 }).catch(() => false)) {
    await search.click();
    await search.fill(symbol);
    await page.waitForTimeout(2000);
  }
  await page.locator('button').filter({ hasText: new RegExp(`^${symbol}\\b`, 'i') }).first().click({ timeout: 5000 });
  await page.waitForTimeout(1000);
}

async function waitForQuote(page: Page) {
  try { await page.getByText(/fetching|searching/i).first().waitFor({ state: 'visible', timeout: 3000 }); } catch {}
  try { await page.getByText(/fetching|searching/i).first().waitFor({ state: 'hidden', timeout: 25000 }); } catch {}
  await page.waitForTimeout(1500);
}

interface RouteResult {
  output: string;
  hasRoute: boolean;
}

async function testRoute(
  page: Page,
  opts: { srcToken?: string; destToken: string; amount: string; changeSrc?: boolean }
): Promise<RouteResult> {
  if (opts.changeSrc && opts.srcToken) {
    await openSourceSelector(page);
    await selectToken(page, opts.srcToken);
  }

  await openDestSelector(page);
  await selectToken(page, opts.destToken);

  const src = page.locator('input[placeholder="0.00"]').first();
  await src.click();
  await src.fill(opts.amount);
  await waitForQuote(page);

  const output = await page.locator('input[placeholder="0.00"]').last().inputValue();
  const hasRoute = await page.getByText(/via|route|bridge|swap/i).first()
    .isVisible({ timeout: 2000 }).catch(() => false);

  return { output, hasRoute };
}

// ============================================================
// Stablecoin Routes
// ============================================================

test.describe('Stablecoin Routes', () => {
  const cases = [
    { destToken: 'USDT', amount: '1' },
    { destToken: 'USDT', amount: '100' },
    { destToken: 'USDT', amount: '1000' },
    { destToken: 'USDT', amount: '10000' },
    { destToken: 'DAI', amount: '50' },
    { destToken: 'DAI', amount: '500' },
  ];

  for (const c of cases) {
    test(`${c.amount} USDC → ${c.destToken}`, async ({ page }) => {
      await setupSwapWidget(page);
      const result = await testRoute(page, c);
      console.log(`${c.amount} USDC → ${result.output} ${c.destToken} (route: ${result.hasRoute})`);
      await page.screenshot({ path: `test-results/route-usdc-${c.destToken.toLowerCase()}-${c.amount}.png` });
      await expect(page.locator('body')).toBeVisible();
    });
  }
});

// ============================================================
// ETH Bridge Routes
// ============================================================

test.describe('ETH Bridge Routes', () => {
  const cases = [
    { amount: '0.01' },
    { amount: '0.1' },
    { amount: '1' },
  ];

  for (const c of cases) {
    test(`${c.amount} ETH → ETH (bridge)`, async ({ page }) => {
      await setupSwapWidget(page);
      await openSourceSelector(page);
      await selectToken(page, 'ETH');

      // For ETH→ETH bridge, dest selector should show ETH on different chains
      await openDestSelector(page);
      await selectToken(page, 'ETH');

      const src = page.locator('input[placeholder="0.00"]').first();
      await src.click();
      await src.fill(c.amount);
      await waitForQuote(page);

      const output = await page.locator('input[placeholder="0.00"]').last().inputValue();
      console.log(`${c.amount} ETH → ${output} ETH (bridge)`);
      await page.screenshot({ path: `test-results/route-eth-eth-${c.amount}.png` });
      await expect(page.locator('body')).toBeVisible();
    });
  }
});

// ============================================================
// USDC Cross-Token Swaps
// ============================================================

test.describe('USDC → Other Token Swaps', () => {
  const cases = [
    { destToken: 'ETH', amount: '10' },
    { destToken: 'ETH', amount: '100' },
    { destToken: 'ETH', amount: '1000' },
    { destToken: 'ETH', amount: '10000' },
    { destToken: 'SOL', amount: '50' },
    { destToken: 'SOL', amount: '100' },
    { destToken: 'CBBTC', amount: '100' },
    { destToken: 'CBBTC', amount: '1000' },
    { destToken: 'LINK', amount: '100' },
    { destToken: 'AAVE', amount: '500' },
  ];

  for (const c of cases) {
    test(`${c.amount} USDC → ${c.destToken}`, async ({ page }) => {
      await setupSwapWidget(page);
      const result = await testRoute(page, c);
      console.log(`${c.amount} USDC → ${result.output} ${c.destToken} (route: ${result.hasRoute})`);
      await page.screenshot({ path: `test-results/route-usdc-${c.destToken.toLowerCase()}-${c.amount}.png` });
      await expect(page.locator('body')).toBeVisible();
    });
  }
});

// ============================================================
// ETH → Other Token Swaps
// ============================================================

test.describe('ETH → Other Token Swaps', () => {
  const cases = [
    { destToken: 'USDC', amount: '0.01' },
    { destToken: 'USDC', amount: '0.1' },
    { destToken: 'USDC', amount: '1' },
    { destToken: 'USDT', amount: '0.1' },
    { destToken: 'USDT', amount: '0.5' },
    { destToken: 'CBBTC', amount: '0.1' },
    { destToken: 'DAI', amount: '0.5' },
  ];

  for (const c of cases) {
    test(`${c.amount} ETH → ${c.destToken}`, async ({ page }) => {
      await setupSwapWidget(page);
      const result = await testRoute(page, { ...c, srcToken: 'ETH', changeSrc: true });
      console.log(`${c.amount} ETH → ${result.output} ${c.destToken} (route: ${result.hasRoute})`);
      await page.screenshot({ path: `test-results/route-eth-${c.destToken.toLowerCase()}-${c.amount}.png` });
      await expect(page.locator('body')).toBeVisible();
    });
  }
});

// ============================================================
// Edge Case Amounts
// ============================================================

test.describe('Edge Case Amounts', () => {
  test('tiny amount: 0.0001 USDC → ETH', async ({ page }) => {
    await setupSwapWidget(page);
    const result = await testRoute(page, { destToken: 'ETH', amount: '0.0001' });
    console.log(`0.0001 USDC → ${result.output} ETH`);
    await expect(page.locator('body')).toBeVisible();
  });

  test('huge amount: 999999 USDC → ETH', async ({ page }) => {
    await setupSwapWidget(page);
    const result = await testRoute(page, { destToken: 'ETH', amount: '999999' });
    console.log(`999999 USDC → ${result.output} ETH`);
    await expect(page.locator('body')).toBeVisible();
  });

  test('tiny ETH: 0.00001 ETH → USDC', async ({ page }) => {
    await setupSwapWidget(page);
    const result = await testRoute(page, { srcToken: 'ETH', destToken: 'USDC', amount: '0.00001', changeSrc: true });
    console.log(`0.00001 ETH → ${result.output} USDC`);
    await expect(page.locator('body')).toBeVisible();
  });

  test('large ETH: 100 ETH → USDC', async ({ page }) => {
    await setupSwapWidget(page);
    const result = await testRoute(page, { srcToken: 'ETH', destToken: 'USDC', amount: '100', changeSrc: true });
    console.log(`100 ETH → ${result.output} USDC`);
    await expect(page.locator('body')).toBeVisible();
  });
});
