/** The example files in docs/guides/use-an-ai-agent.md, which people give to AI agents, must import as the guide says. */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const guide = readFileSync('docs/guides/use-an-ai-agent.md', 'utf8');
const [file, workout] = [...guide.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => JSON.parse(match[1]!));

async function importFile(page: Page, contents: unknown): Promise<void> {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Backup & export' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import data' }).click();
  await (await chooser).setFiles({ name: 'plan.forge', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(contents)) });
}

test('the guide’s files add a routine and a workout, and a shared file updates the routine', async ({ page }) => {
  await importFile(page, { ...file, workouts: { activeWorkout: null, completedWorkouts: [workout] } });
  await page.getByRole('button', { name: 'Import 2 items' }).click();
  await page.getByTestId('import-selection-summary').getByRole('button', { name: 'Done' }).click();

  // The shape of a routine shared from Plans: the same file with a `share` block and one changed value.
  const changed = structuredClone(file);
  changed.share = { kind: 'routine', title: 'Upper body A', summary: '2 exercises' };
  changed.selection = { workouts: false, plans: true, exercises: false, workoutTypes: false, measurements: false };
  for (const set of changed.plans.standaloneRoutines[0].exercises[0].sets) set.weight = '65';
  await importFile(page, changed);
  await expect(page.getByText('Review update', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Update', exact: true }).click();

  await page.goto('/');
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByRole('button', { name: 'Open Easy run' }).click();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await expect(page.getByTestId('workout-details-summary')).toContainText('30');

  await page.goto('/');
  await page.getByRole('tab', { name: 'Plans' }).click();
  await expect(page.getByRole('button', { name: 'Routine actions for Upper body A 2' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Routine actions for Upper body A' }).click();
  await page.getByTestId('plans-options-sheet').getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('Barbell Bench Press', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Kg for set 1')).toHaveValue('65');
});
