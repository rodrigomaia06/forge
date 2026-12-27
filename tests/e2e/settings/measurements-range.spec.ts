import { expect, test } from '@playwright/test';

test('a 7-day range with no entries keeps the selector and draws the earlier value flat', async ({ page }) => {
  await page.addInitScript(() => {
    const daysAgo = (n: number) => {
      const d = new Date();
      d.setDate(d.getDate() - n);
      return d.toLocaleDateString('en-CA');
    };
    localStorage.setItem('@forge/settings-preferences', JSON.stringify({
      appearance: 'dark',
      dailyMeasurementDefinitions: [{ id: 'weight', name: 'Body weight', unit: 'kg', icon: 'weight', color: '#4D7B67' }],
      dailyMeasurementEntries: [
        { id: 'a', definitionId: 'weight', date: daysAgo(40), value: 82 },
        { id: 'b', definitionId: 'weight', date: daysAgo(20), value: 80 },
      ],
    }));
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Measurements', exact: true }).click();
  const range = page.getByLabel('Chart range');
  await range.getByText('7d', { exact: true }).click();
  await expect(range).toBeVisible();
  await expect(page.getByText('No trend yet')).toHaveCount(0);
  await expect(page.getByText(/^Low/)).toBeVisible();
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/measurements-7d.png` });
  await range.getByText('30d', { exact: true }).click();
  await expect(page.getByText(/^Low/)).toBeVisible();
});
