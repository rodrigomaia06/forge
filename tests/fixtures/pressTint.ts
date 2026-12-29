import { expect, type Locator } from '@playwright/test';

const measure = (element: Locator) =>
  element.evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    const radius = parseFloat(getComputedStyle(node).borderTopLeftRadius) || 0;
    return { x, y, width, height, radius: Math.min(radius, width / 2, height / 2) };
  });

/** While a control is held, its tint must be the painted shape: same rect and corner radius. */
export async function expectTintOnShape(layer: Locator, shape: Locator, name = '') {
  // Retried until the press scale settles, so both are measured in the same state.
  await expect(async () => {
    const tint = await measure(layer);
    const painted = await measure(shape);
    for (const key of ['x', 'y', 'width', 'height', 'radius'] as const)
      expect(Math.abs(tint[key] - painted[key]), `${name} ${key}`).toBeLessThanOrEqual(0.5);
  }).toPass({ timeout: 2000 });
}
