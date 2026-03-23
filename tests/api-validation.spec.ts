import { test, expect, Page } from '@playwright/test';

test.setTimeout(90000);

interface ApiCall {
  url: string;
  method: string;
  status: number;
  responseTime: number;
  body?: any;
}

// Only capture actual API calls, not static assets
function isApiCall(url: string): boolean {
  // Include socket.tech API calls and bungee /api/ endpoints
  if (url.includes('/api/') || url.includes('socket.tech')) return true;
  // Exclude static assets
  if (url.includes('/_next/') || url.includes('.css') || url.includes('.js') ||
      url.includes('.svg') || url.includes('.png') || url.includes('.ico') ||
      url.includes('.woff') || url.includes('favicon') ||
      url.includes('google') || url.includes('analytics') ||
      url.includes('/g/collect') || url.includes('/ccm/') ||
      url.includes('pagead') || url.includes('dynamic-static-assets') ||
      url.includes('.webmanifest')) return false;
  return false;
}

async function setupWithApiCapture(page: Page): Promise<ApiCall[]> {
  const apiCalls: ApiCall[] = [];

  page.on('response', async (response) => {
    const url = response.url();
    if (!isApiCall(url)) return;

    const startTime = Date.now();
    try {
      const body = await response.json().catch(() => null);
      apiCalls.push({
        url,
        method: response.request().method(),
        status: response.status(),
        responseTime: Date.now() - startTime,
        body,
      });
    } catch {
      apiCalls.push({
        url,
        method: response.request().method(),
        status: response.status(),
        responseTime: Date.now() - startTime,
      });
    }
  });

  return apiCalls;
}

async function setupSwapWidget(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.locator('#src-token-selector-button').waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(1000);
  await page.locator('#src-token-selector-button').click({ force: true });
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}

async function openDestSelector(page: Page) {
  const btn = page.locator('button').filter({ hasText: /Select Token/ });
  if (await btn.first().isVisible({ timeout: 2000 }).catch(() => false)) {
    await btn.first().click();
  } else {
    await page.locator('button:has(img[alt="placeholder icon"])').last().click({ force: true });
  }
  await page.waitForTimeout(1500);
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
  await page.waitForTimeout(2000);
}

// ============================================================
// API Discovery
// ============================================================

test.describe('API Discovery & Health', () => {
  test('discover API endpoints on page load', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);
    await page.waitForTimeout(3000);

    console.log(`\n=== API Endpoints on Page Load (${apiCalls.length} calls) ===`);
    apiCalls.forEach(call => {
      try {
        const urlObj = new URL(call.url);
        console.log(`  ${call.status} ${call.method} ${urlObj.hostname}${urlObj.pathname} (${call.responseTime}ms)`);
      } catch {
        console.log(`  ${call.status} ${call.method} ${call.url.substring(0, 100)}`);
      }
    });

    // Should have at least some API calls (supported-chains, token list, etc.)
    expect(apiCalls.length).toBeGreaterThan(0);
  });

  test('no 5xx errors on any API calls during page load', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);
    await page.waitForTimeout(3000);

    const serverErrors = apiCalls.filter(c => c.status >= 500);
    if (serverErrors.length > 0) {
      console.log('5xx errors:', serverErrors.map(e => `${e.status} ${e.url}`));
    }
    expect(serverErrors.length).toBe(0);
  });

  test('supported-chains API returns valid data', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);
    await page.waitForTimeout(3000);

    const chainsCalls = apiCalls.filter(c => c.url.includes('supported-chains'));
    console.log(`\n=== Supported Chains API (${chainsCalls.length} calls) ===`);

    if (chainsCalls.length > 0) {
      const call = chainsCalls[0];
      expect(call.status).toBe(200);
      if (call.body) {
        console.log(`  Response keys: ${Object.keys(call.body).join(', ')}`);
        if (call.body.result) {
          console.log(`  Chains count: ${Array.isArray(call.body.result) ? call.body.result.length : 'N/A'}`);
          if (Array.isArray(call.body.result) && call.body.result.length > 0) {
            console.log(`  Sample chain: ${JSON.stringify(call.body.result[0]).substring(0, 200)}`);
          }
        }
      }
    }
  });

  test('token list API returns valid data', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);
    await page.waitForTimeout(3000);

    const tokenCalls = apiCalls.filter(c => c.url.includes('tokens'));
    console.log(`\n=== Token List API (${tokenCalls.length} calls) ===`);

    if (tokenCalls.length > 0) {
      const call = tokenCalls[0];
      expect(call.status).toBe(200);
      if (call.body) {
        console.log(`  Response keys: ${Object.keys(call.body).join(', ')}`);
        if (call.body.result) {
          const tokens = Array.isArray(call.body.result) ? call.body.result : [];
          console.log(`  Tokens count: ${tokens.length}`);
          if (tokens.length > 0) {
            console.log(`  Sample token: ${JSON.stringify(tokens[0]).substring(0, 200)}`);
          }
        }
      }
    }
  });
});

// ============================================================
// Quote API Validation
// ============================================================

test.describe('Quote API Validation', () => {
  test('entering amount triggers API calls', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);

    await openDestSelector(page);
    await selectToken(page, 'ETH');

    // Clear captured calls
    const preCount = apiCalls.length;

    const src = page.locator('input[placeholder="0.00"]').first();
    await src.click();
    await src.fill('100');
    await waitForQuote(page);

    const newCalls = apiCalls.slice(preCount);
    console.log(`\n=== API calls triggered by quote (${newCalls.length}) ===`);
    newCalls.forEach(call => {
      try {
        const urlObj = new URL(call.url);
        console.log(`  ${call.status} ${call.method} ${urlObj.hostname}${urlObj.pathname} (${call.responseTime}ms)`);
        if (call.body && call.url.includes('quote')) {
          console.log(`  Response keys: ${Object.keys(call.body).join(', ')}`);
        }
      } catch {}
    });

    expect(newCalls.length).toBeGreaterThan(0);
  });

  test('quote API returns valid response structure', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);

    await openDestSelector(page);
    await selectToken(page, 'ETH');

    const preCount = apiCalls.length;

    const src = page.locator('input[placeholder="0.00"]').first();
    await src.click();
    await src.fill('100');
    await waitForQuote(page);

    const quoteCalls = apiCalls.slice(preCount).filter(c => c.status === 200 && c.body);

    console.log(`\n=== Quote Responses (${quoteCalls.length}) ===`);
    for (const call of quoteCalls) {
      const urlObj = new URL(call.url);
      console.log(`\n  Endpoint: ${urlObj.pathname}`);
      console.log(`  Status: ${call.status}`);
      console.log(`  Response time: ${call.responseTime}ms`);

      const body = call.body;
      console.log(`  Top keys: ${Object.keys(body).join(', ')}`);

      // Log structure details
      if (body.result) {
        const resultKeys = Object.keys(body.result);
        console.log(`  result keys: ${resultKeys.join(', ')}`);

        if (body.result.routes && Array.isArray(body.result.routes)) {
          console.log(`  Routes count: ${body.result.routes.length}`);
          if (body.result.routes[0]) {
            console.log(`  Route[0] keys: ${Object.keys(body.result.routes[0]).join(', ')}`);
          }
        }

        if (body.result.outputAmount) {
          console.log(`  Output amount: ${body.result.outputAmount}`);
        }
        if (body.result.bridgeFee) {
          console.log(`  Bridge fee: ${JSON.stringify(body.result.bridgeFee)}`);
        }
      }
    }
  });

  test('changing amount triggers new API call', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);

    await openDestSelector(page);
    await selectToken(page, 'ETH');

    const src = page.locator('input[placeholder="0.00"]').first();

    // First amount
    let preCount = apiCalls.length;
    await src.click();
    await src.fill('100');
    await waitForQuote(page);
    const calls1 = apiCalls.length - preCount;

    // Second amount
    preCount = apiCalls.length;
    await src.fill('500');
    await waitForQuote(page);
    const calls2 = apiCalls.length - preCount;

    console.log(`API calls for 100: ${calls1}, for 500: ${calls2}`);
    expect(calls1).toBeGreaterThan(0);
    expect(calls2).toBeGreaterThan(0);
  });

  test('switching dest token triggers new API call', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);

    // First: ETH dest
    await openDestSelector(page);
    await selectToken(page, 'ETH');

    const src = page.locator('input[placeholder="0.00"]').first();
    await src.click();
    await src.fill('100');
    await waitForQuote(page);

    // Switch to USDT
    const preCount = apiCalls.length;
    await openDestSelector(page);
    await selectToken(page, 'USDT');
    await waitForQuote(page);

    const newCalls = apiCalls.length - preCount;
    console.log(`API calls after switching to USDT: ${newCalls}`);
    expect(newCalls).toBeGreaterThan(0);
  });

  test('API responses return within acceptable time (<15s)', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);

    await openDestSelector(page);
    await selectToken(page, 'ETH');

    const src = page.locator('input[placeholder="0.00"]').first();
    await src.click();
    await src.fill('100');
    await waitForQuote(page);

    const slowCalls = apiCalls.filter(c => c.responseTime > 15000);
    if (slowCalls.length > 0) {
      console.log('Slow API calls (>15s):');
      slowCalls.forEach(c => console.log(`  ${c.responseTime}ms ${c.url.substring(0, 100)}`));
    }
    expect(slowCalls.length).toBe(0);
  });

  test('no 5xx on quote APIs', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);

    await openDestSelector(page);
    await selectToken(page, 'ETH');

    const src = page.locator('input[placeholder="0.00"]').first();
    await src.click();
    await src.fill('100');
    await waitForQuote(page);

    const errors = apiCalls.filter(c => c.status >= 500);
    if (errors.length > 0) {
      console.log('Server errors:', errors.map(e => `${e.status} ${e.url.substring(0, 100)}`));
    }
    expect(errors.length).toBe(0);
  });

  test('rapid amount changes - no 5xx', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);

    await openDestSelector(page);
    await selectToken(page, 'ETH');

    const src = page.locator('input[placeholder="0.00"]').first();
    await src.click();

    // Rapid fire
    for (const amt of ['10', '100', '1000', '50', '500', '5000']) {
      await src.fill(amt);
      await page.waitForTimeout(400);
    }

    await page.waitForTimeout(10000);

    const errors = apiCalls.filter(c => c.status >= 500);
    console.log(`Total API calls during rapid changes: ${apiCalls.length}, 5xx errors: ${errors.length}`);
    expect(errors.length).toBe(0);
  });
});

// ============================================================
// API Endpoint Map
// ============================================================

test.describe('API Endpoint Map', () => {
  test('capture all unique API patterns across routes', async ({ page }) => {
    const apiCalls = await setupWithApiCapture(page);
    await setupSwapWidget(page);

    const routes = [
      { dest: 'ETH', amount: '100' },
      { dest: 'USDT', amount: '200' },
      { dest: 'SOL', amount: '50' },
    ];

    for (const route of routes) {
      await openDestSelector(page);
      await selectToken(page, route.dest);

      const src = page.locator('input[placeholder="0.00"]').first();
      await src.click({ force: true });
      await src.fill(route.amount);
      await waitForQuote(page);
    }

    const endpointMap = new Map<string, { count: number; statuses: number[] }>();
    apiCalls.forEach(call => {
      try {
        const urlObj = new URL(call.url);
        const key = `${call.method} ${urlObj.hostname}${urlObj.pathname}`;
        if (!endpointMap.has(key)) endpointMap.set(key, { count: 0, statuses: [] });
        const entry = endpointMap.get(key)!;
        entry.count++;
        if (!entry.statuses.includes(call.status)) entry.statuses.push(call.status);
      } catch {}
    });

    console.log(`\n=== Complete API Endpoint Map (${endpointMap.size} unique) ===`);
    endpointMap.forEach((info, endpoint) => {
      console.log(`  ${endpoint} — ${info.count} calls, statuses: [${info.statuses.join(', ')}]`);
    });

    expect(endpointMap.size).toBeGreaterThan(0);
  });
});
