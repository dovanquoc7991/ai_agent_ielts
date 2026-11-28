import { test, expect } from '@playwright/test';
test('prod build: /dev/ui and shell routes are 404 pages', async ({ page }) => {
  for (const p of ['/dev/ui', '/dev/ui/shell/customer']) {
    await page.goto('http://localhost:4173' + p);
    await expect(page.getByText(/404|not found/i).first()).toBeVisible();
    await expect(page.getByText(/component gallery|UI gallery/i)).toHaveCount(0);
  }
});
