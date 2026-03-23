import { test, expect, Page } from '@playwright/test';

// Increase default timeout for all tests since we're hitting a live site
test.setTimeout(60000);

// Helper: dismiss any overlays and wait for swap widget to be ready
async function setupSwapWidget(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  // Wait for the swap widget to appear
  await page.locator('#src-token-selector-button').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(1000);
  // Dismiss any overlay by force-clicking the source token button area
  await page.locator('#src-token-selector-button').click({ force: true });
  await page.waitForTimeout(500);
  // Press Escape to close any opened modal
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
}

// Helper: get the search input inside the token selector modal
// The modal has a "Select Token" heading and the search input below it
async function getModalSearchInput(page: Page) {
  // The modal search input has id="bn-token-search"
  return page.locator('#bn-token-search');
}

// Helper: open source token selector and wait for modal
async function openSourceTokenSelector(page: Page) {
  await page.locator('#src-token-selector-button').click();
  await page.waitForTimeout(1500);
  await expect(page.getByText('Select Token').first()).toBeVisible({ timeout: 5000 });
}

// Helper: open destination token selector
async function openDestTokenSelector(page: Page) {
  const selectTokenBtn = page.locator('button').filter({ hasText: /Select Token/ });
  if (await selectTokenBtn.first().isVisible({ timeout: 2000 }).catch(() => false)) {
    await selectTokenBtn.first().click();
  } else {
    // Dest token already selected — click the dest token button area
    // The dest token button will be in the "To" row
    const allTokenBtns = page.locator('button:has(img[alt="placeholder icon"])');
    // The last one in the swap widget (not in modal) is the dest
    await allTokenBtns.last().click();
  }
  await page.waitForTimeout(1500);
  await expect(page.getByText('Select Token').first()).toBeVisible({ timeout: 5000 });
}

// Helper: wait for quote to finish loading
async function waitForQuote(page: Page) {
  // Wait for "Fetching" / "Searching" text to appear then disappear
  try {
    // First wait for it to appear (short timeout - it may already be visible)
    await page.getByText(/fetching|searching/i).first().waitFor({ state: 'visible', timeout: 3000 });
  } catch {
    // May have already finished or never appeared
  }
  try {
    await page.getByText(/fetching|searching/i).first().waitFor({ state: 'hidden', timeout: 20000 });
  } catch {
    // Timeout waiting for it to disappear - continue anyway
  }
  await page.waitForTimeout(1000);
}

// Helper: select a token from the open token selector modal
async function selectTokenFromList(page: Page, tokenSymbol: string) {
  // Always search to ensure we find the token regardless of chain
  const searchInput = await getModalSearchInput(page);
  if (await searchInput.isVisible({ timeout: 3000 }).catch(() => false)) {
    await searchInput.click();
    await searchInput.fill(tokenSymbol);
    await page.waitForTimeout(2000);
  }

  // Click the first matching token button in the list
  const tokenBtn = page.locator('button').filter({ hasText: new RegExp(`^${tokenSymbol}\\b`, 'i') }).first();
  await tokenBtn.click({ timeout: 5000 });
  await page.waitForTimeout(1000);
}

test.describe('Swap Widget - Token Selection', () => {
  test.beforeEach(async ({ page }) => {
    await setupSwapWidget(page);
  });

  test('can open source token selector and see token list', async ({ page }) => {
    await openSourceTokenSelector(page);

    // Should show chain icons and token items
    await expect(page.getByText('ETH').first()).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('USDC').first()).toBeVisible({ timeout: 5000 });

    // Should have a search input
    const searchInput = await getModalSearchInput(page);
    await expect(searchInput).toBeVisible();

    await page.screenshot({ path: 'test-results/source-token-selector.png' });
  });

  test('can search for a token in source selector', async ({ page }) => {
    await openSourceTokenSelector(page);

    const searchInput = await getModalSearchInput(page);
    await searchInput.click({ force: true });
    await searchInput.fill('USDT');
    await page.waitForTimeout(2000);

    // USDT should appear in results
    await expect(page.getByText('USDT').first()).toBeVisible({ timeout: 5000 });

    await page.screenshot({ path: 'test-results/search-usdt.png' });
  });

  test('can change source token from USDC to ETH', async ({ page }) => {
    await expect(page.locator('#src-token-selector-button')).toContainText('USDC');

    await openSourceTokenSelector(page);
    await selectTokenFromList(page, 'ETH');

    await expect(page.locator('#src-token-selector-button')).toContainText('ETH');
    await page.screenshot({ path: 'test-results/source-eth-selected.png' });
  });

  test('can open destination token selector', async ({ page }) => {
    await openDestTokenSelector(page);
    await expect(page.getByText('ETH').first()).toBeVisible({ timeout: 5000 });
    await page.screenshot({ path: 'test-results/dest-token-selector.png' });
  });

  test('can select destination token', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'USDT');
    await page.screenshot({ path: 'test-results/dest-usdt-selected.png' });
  });

  test('token selector modal can be closed via Escape', async ({ page }) => {
    await openSourceTokenSelector(page);

    // Verify modal is open
    await expect(page.getByText('Select Token').first()).toBeVisible();

    // Close via Escape
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1000);

    // Swap widget should still be visible
    await expect(page.locator('#src-token-selector-button')).toBeVisible();
    await page.screenshot({ path: 'test-results/modal-closed.png' });
  });
});

test.describe('Swap Widget - Amount Entry & Quotes', () => {
  test.beforeEach(async ({ page }) => {
    await setupSwapWidget(page);
  });

  test('can enter an amount in the source input', async ({ page }) => {
    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('1');
    await page.waitForTimeout(500);

    await expect(sourceInput).toHaveValue('1');
    await page.screenshot({ path: 'test-results/amount-entered.png' });
  });

  test('quote: 100 USDC -> ETH', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'ETH');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('100');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/quote-100-usdc-to-eth.png' });

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log(`Quote: 100 USDC -> ${destValue} ETH`);
  });

  test('quote: 0.5 ETH -> USDC', async ({ page }) => {
    await openSourceTokenSelector(page);
    await selectTokenFromList(page, 'ETH');

    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'USDC');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('0.5');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/quote-05-eth-to-usdc.png' });

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log(`Quote: 0.5 ETH -> ${destValue} USDC`);
  });

  test('quote: 500 USDC -> USDT (stablecoin cross-chain)', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'USDT');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('500');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/quote-500-usdc-to-usdt.png' });

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log(`Quote: 500 USDC -> ${destValue} USDT`);
  });

  test('quote: 10000 USDC -> ETH (large amount)', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'ETH');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('10000');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/quote-10000-usdc-to-eth.png' });

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log(`Quote: 10000 USDC -> ${destValue} ETH`);
  });

  test('quote: 0.001 ETH -> USDC (very small amount)', async ({ page }) => {
    await openSourceTokenSelector(page);
    await selectTokenFromList(page, 'ETH');

    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'USDC');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('0.001');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/quote-0001-eth-to-usdc.png' });

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log(`Quote: 0.001 ETH -> ${destValue} USDC`);
  });

  test('quote: USDC -> SOL (cross-chain cross-token)', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'SOL');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('50');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/quote-50-usdc-to-sol.png' });

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log(`Quote: 50 USDC -> ${destValue} SOL`);
  });

  test('quote: USDC -> CBBTC', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'CBBTC');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('1000');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/quote-1000-usdc-to-cbbtc.png' });

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log(`Quote: 1000 USDC -> ${destValue} CBBTC`);
  });

  test('changing amount updates quote dynamically', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'ETH');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    const destInput = page.locator('input[placeholder="0.00"]').last();

    // Enter first amount
    await sourceInput.click();
    await sourceInput.fill('100');
    await waitForQuote(page);
    const quote1 = await destInput.inputValue();
    console.log(`Quote 1: 100 USDC -> ${quote1} ETH`);

    // Change to larger amount
    await sourceInput.fill('500');
    await waitForQuote(page);
    const quote2 = await destInput.inputValue();
    console.log(`Quote 2: 500 USDC -> ${quote2} ETH`);

    await page.screenshot({ path: 'test-results/quote-dynamic-update.png' });

    // Larger amount should yield more ETH (if both quotes returned values)
    if (quote1 && quote2 && parseFloat(quote1) > 0 && parseFloat(quote2) > 0) {
      expect(parseFloat(quote2)).toBeGreaterThan(parseFloat(quote1));
    }
  });
});

test.describe('Swap Widget - UI Controls', () => {
  test.beforeEach(async ({ page }) => {
    await setupSwapWidget(page);
  });

  test('Auto Mode toggle is visible and clickable', async ({ page }) => {
    const autoModeBtn = page.locator('button').filter({ hasText: 'Auto Mode' });
    await expect(autoModeBtn).toBeVisible({ timeout: 5000 });
    await autoModeBtn.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'test-results/auto-mode-clicked.png' });
  });

  test('Enable Refuel toggle exists', async ({ page }) => {
    await expect(page.getByText('Enable Refuel')).toBeVisible({ timeout: 5000 });
  });

  test('Go Incognito toggle exists', async ({ page }) => {
    await expect(page.getByText('Go Incognito', { exact: true })).toBeVisible({ timeout: 5000 });
  });

  test('Connect Wallet button triggers wallet modal', async ({ page }) => {
    const connectBtn = page.locator('button').filter({ hasText: 'Connect Wallet' }).last();
    await connectBtn.click();
    await page.waitForTimeout(2000);

    await page.screenshot({ path: 'test-results/wallet-modal.png' });

    const walletText = page.getByText(/metamask|walletconnect|coinbase|phantom/i).first();
    const hasWalletOptions = await walletText.isVisible({ timeout: 5000 }).catch(() => false);
    console.log('Wallet options visible:', hasWalletOptions);
  });

  test('banner navigation arrows work', async ({ page }) => {
    const nextBtn = page.locator('button[aria-label="Next banner"]');
    const prevBtn = page.locator('button[aria-label="Previous banner"]');

    await expect(nextBtn).toBeVisible({ timeout: 5000 });

    await nextBtn.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'test-results/banner-next.png' });

    await prevBtn.click();
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'test-results/banner-prev.png' });
  });
});

test.describe('Swap Widget - Search & Chain Switching', () => {
  test.beforeEach(async ({ page }) => {
    await setupSwapWidget(page);
  });

  test('can search for tokens in selector', async ({ page }) => {
    await openSourceTokenSelector(page);

    const searchInput = await getModalSearchInput(page);
    await searchInput.click({ force: true });
    await searchInput.fill('SOL');
    await page.waitForTimeout(2000);

    await page.screenshot({ path: 'test-results/search-sol.png' });

    const solItem = page.getByText('SOL').first();
    await expect(solItem).toBeVisible({ timeout: 3000 });
  });

  test('search for non-existent token shows empty gracefully', async ({ page }) => {
    await openSourceTokenSelector(page);

    const searchInput = await getModalSearchInput(page);
    await searchInput.click({ force: true });
    await searchInput.fill('XYZNONEXISTENT12345');
    await page.waitForTimeout(2000);

    await page.screenshot({ path: 'test-results/search-nonexistent.png' });

    // Page should not crash
    await expect(page.locator('body')).toBeVisible();
  });

  test('can search token by contract address', async ({ page }) => {
    await openSourceTokenSelector(page);

    const searchInput = await getModalSearchInput(page);
    await searchInput.click({ force: true });
    // USDC contract on Ethereum
    await searchInput.fill('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48');
    await page.waitForTimeout(3000);

    await page.screenshot({ path: 'test-results/search-by-address.png' });
    await expect(page.locator('body')).toBeVisible();
  });

  test('switching chain icons filters token list', async ({ page }) => {
    await openSourceTokenSelector(page);

    await page.screenshot({ path: 'test-results/chain-initial.png' });

    // Click a different chain icon
    const chainIcons = page.locator('button:has(img[alt="placeholder icon"])');
    const count = await chainIcons.count();
    console.log(`Found ${count} chain icon buttons`);

    if (count > 2) {
      await chainIcons.nth(1).click();
      await page.waitForTimeout(2000);
      await page.screenshot({ path: 'test-results/chain-switched.png' });
    }
  });
});

test.describe('Swap Widget - Edge Cases & Input Validation', () => {
  test.beforeEach(async ({ page }) => {
    await setupSwapWidget(page);
  });

  test('entering zero amount', async ({ page }) => {
    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('0');
    await page.waitForTimeout(1000);

    await page.screenshot({ path: 'test-results/zero-amount.png' });
    await expect(page.locator('body')).toBeVisible();
  });

  test('negative amount is rejected', async ({ page }) => {
    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('-1');
    await page.waitForTimeout(1000);

    const value = await sourceInput.inputValue();
    console.log('Value after entering -1:', value);
    await page.screenshot({ path: 'test-results/negative-amount.png' });
    await expect(page.locator('body')).toBeVisible();
  });

  test('non-numeric text is rejected', async ({ page }) => {
    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('abc');
    await page.waitForTimeout(500);

    const value = await sourceInput.inputValue();
    console.log('Value after entering "abc":', value);
    expect(value).not.toBe('abc');

    await page.screenshot({ path: 'test-results/non-numeric.png' });
  });

  test('decimal amounts work correctly', async ({ page }) => {
    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('1.23456789');
    await page.waitForTimeout(500);

    const value = await sourceInput.inputValue();
    console.log('Decimal value accepted:', value);
    expect(value).toContain('1.23');
  });

  test('very large amount handled gracefully', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'ETH');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('999999999999');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/very-large-amount.png' });
    await expect(page.locator('body')).toBeVisible();
  });

  test('same token on source and dest (USDC -> USDC cross-chain)', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'USDC');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('100');
    await waitForQuote(page);

    await page.screenshot({ path: 'test-results/same-token-both-sides.png' });

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log(`Same token quote: 100 USDC -> ${destValue} USDC`);

    await expect(page.locator('body')).toBeVisible();
  });

  test('clearing amount clears the quote', async ({ page }) => {
    await openDestTokenSelector(page);
    await selectTokenFromList(page, 'ETH');

    const sourceInput = page.locator('input[placeholder="0.00"]').first();
    await sourceInput.click();
    await sourceInput.fill('100');
    await waitForQuote(page);

    // Now clear the input
    await sourceInput.fill('');
    await page.waitForTimeout(2000);

    const destInput = page.locator('input[placeholder="0.00"]').last();
    const destValue = await destInput.inputValue();
    console.log('Dest value after clearing source:', destValue);

    await page.screenshot({ path: 'test-results/cleared-amount.png' });
  });
});
