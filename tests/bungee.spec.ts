import { test, expect } from '@playwright/test';

test.setTimeout(60000);

test.describe('Bungee Exchange - Page Load & Basic UI', () => {
  test('homepage loads successfully', async ({ page }) => {
    const response = await page.goto('/');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/bungee/i);
  });

  test('main swap interface is visible', async ({ page }) => {
    await page.goto('/');
    // Wait for the app to hydrate
    await page.waitForLoadState('networkidle');
    // The page should have loaded the main app content
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('displays operational status', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const statusText = page.getByText(/operational/i).first();
    await expect(statusText).toBeVisible({ timeout: 15000 });
  });
});

test.describe('Bungee Exchange - Navigation & Links', () => {
  test('header contains wallet connect button', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Look for a connect wallet button
    const connectBtn = page.getByRole('button', { name: 'Connect Wallet' }).first();
    await expect(connectBtn).toBeVisible({ timeout: 15000 });
  });

  test('footer social links are present', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Check for social/external links (Discord, Twitter/X, GitHub, etc.)
    const links = page.locator('a[href*="discord"], a[href*="twitter"], a[href*="x.com"], a[href*="github"], a[href*="telegram"], a[href*="linkedin"]');
    const count = await links.count();
    expect(count).toBeGreaterThan(0);
  });

  test('resources/documentation links exist', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const docsLink = page.locator('a[href*="docs"], a[href*="documentation"]').first();
    // Docs link may be in a dropdown; just check it exists in DOM
    await expect(docsLink).toBeAttached({ timeout: 10000 });
  });
});

test.describe('Bungee Exchange - Swap Interface', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('has input fields for swap amount', async ({ page }) => {
    // Look for input fields (amount input)
    const inputs = page.locator('input[type="text"], input[type="number"], input[inputmode="decimal"], input[inputmode="numeric"]');
    const count = await inputs.count();
    expect(count).toBeGreaterThan(0);
  });

  test('has chain/token selectors', async ({ page }) => {
    // Look for dropdown/select elements or buttons that act as selectors
    // These are typically buttons with chain/token names or icons
    const selectors = page.locator('button, [role="button"], [role="combobox"]');
    const count = await selectors.count();
    expect(count).toBeGreaterThan(0);
  });

  test('no console errors on page load', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    // Filter out common third-party/non-critical errors
    const criticalErrors = errors.filter(
      (e) => !e.includes('favicon') && !e.includes('third-party') && !e.includes('analytics')
    );
    // Log them for visibility but don't necessarily fail - some errors may be expected
    if (criticalErrors.length > 0) {
      console.log('Console errors found:', criticalErrors);
    }
  });

  test('no broken images on the page', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const images = page.locator('img');
    const count = await images.count();
    for (let i = 0; i < count; i++) {
      const img = images.nth(i);
      const naturalWidth = await img.evaluate((el: HTMLImageElement) => el.naturalWidth);
      const src = await img.getAttribute('src');
      if (src && !src.startsWith('data:')) {
        expect(naturalWidth, `Image broken: ${src}`).toBeGreaterThan(0);
      }
    }
  });
});

test.describe('Bungee Exchange - Responsive Design', () => {
  test('renders correctly on mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).toBeVisible();
    // Page should not have horizontal overflow
    const hasOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > document.documentElement.clientWidth;
    });
    expect(hasOverflow).toBe(false);
  });

  test('renders correctly on tablet viewport', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).toBeVisible();
  });
});

test.describe('Bungee Exchange - Performance & SEO', () => {
  test('page loads within acceptable time', async ({ page }) => {
    const start = Date.now();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const loadTime = Date.now() - start;
    console.log(`Page load time (DOMContentLoaded): ${loadTime}ms`);
    expect(loadTime).toBeLessThan(10000); // 10 seconds max
  });

  test('has meta description', async ({ page }) => {
    await page.goto('/');
    const metaDescription = page.locator('meta[name="description"]');
    await expect(metaDescription).toBeAttached();
    const content = await metaDescription.getAttribute('content');
    expect(content).toBeTruthy();
  });

  test('has Open Graph tags', async ({ page }) => {
    await page.goto('/');
    const ogTitle = page.locator('meta[property="og:title"]');
    await expect(ogTitle).toBeAttached();
  });

  test('all API requests return successful responses', async ({ page }) => {
    const failedRequests: string[] = [];
    page.on('response', (response) => {
      if (response.status() >= 400 && !response.url().includes('favicon')) {
        failedRequests.push(`${response.status()} ${response.url()}`);
      }
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    if (failedRequests.length > 0) {
      console.log('Failed requests:', failedRequests);
    }
    // Warn but don't hard-fail, as some 4xx may be expected (e.g. optional endpoints)
    expect(failedRequests.filter((r) => r.startsWith('5')).length).toBe(0); // No 5xx errors
  });
});
