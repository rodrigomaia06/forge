import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { expectTintOnShape } from '../../fixtures/pressTint';

async function inspectPress(page: Page, control: Locator, info: TestInfo, name: string, activate = false, shape: Locator = control) {
  await control.scrollIntoViewIfNeeded();
  const bounds = await control.boundingBox();
  if (!bounds) throw new Error('Press target must be visible');
  const opacity = await control.evaluate((node) => getComputedStyle(node).opacity);
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.down();
  const layer = control.getByTestId('forge-press-state-layer');
  await expect(layer).toBeVisible();
  await expectTintOnShape(layer, shape, name);
  await expect(control).toHaveCSS('opacity', opacity);
  await control.screenshot({ path: info.outputPath(`${name}-pressed.png`) });
  if (!activate) await page.mouse.move(1, 1);
  await page.mouse.up();
  await expect(layer).toHaveCount(0);
}

for (const appearance of ['light', 'dark'] as const) {
  test(`${appearance} whole controls tint in headers, settings, selectors and tabs`, async ({ page }, info) => {
    await page.addInitScript((appearance) => {
      localStorage.setItem('@forge/settings-preferences', JSON.stringify({ appearance }));
    }, appearance);
    await page.goto('/');
    await inspectPress(page, page.getByRole('button', { name: 'Start workout', exact: true }), info, 'primary-button');
    // A tab tints the shape of the selection pill, which only the selected one paints.
    const pill = page.getByTestId('dashboard-nav-selection-pill');
    await inspectPress(page, page.getByRole('tab', { name: 'Dashboard', exact: true }), info, 'tab', false, pill);
    await page.getByRole('tab', { name: 'Settings', exact: true }).click();
    await inspectPress(page, page.getByRole('button', { name: 'Workout types', exact: true }), info, 'settings-row');
    await page.getByRole('button', { name: 'Workout types', exact: true }).click();
    await page.getByRole('button', { name: 'Strength workout type', exact: true }).click();
    await inspectPress(page, page.getByRole('button', { name: 'Workout type color', exact: true }), info, 'editor-row');
    await page.getByRole('button', { name: 'Workout type color', exact: true }).click();
    const picker = page.getByTestId('workout-type-color-picker');
    await expect(picker).toBeVisible();
    const close = picker.getByRole('button', { name: 'Close workout type color', exact: true }).last();
    await expect(close.locator('..').locator('[style*="backdrop-filter"]')).toHaveCSS('border-radius', '22px');
    await inspectPress(page, picker.getByRole('button', { name: 'Close workout type color', exact: true }).last(), info, 'close-circle', true, close.locator('..'));
    await expect(picker).toHaveCount(0);
    await page.getByRole('button', { name: 'Workout type color', exact: true }).click();
    const preset = picker.getByRole('radio', { name: 'Use Red color', exact: true });
    // Unselected, a preset paints only its dot; once selected, the ring around it too.
    await inspectPress(page, preset, info, 'colored-swatch', true, preset.locator(':scope > div').first());
    await expect(preset).toBeChecked();
    await inspectPress(page, preset, info, 'selected-swatch', true);
    await inspectPress(page, picker.getByRole('button', { name: 'Apply color #F27D7D', exact: true }), info, 'final-action', true);
  });
}
