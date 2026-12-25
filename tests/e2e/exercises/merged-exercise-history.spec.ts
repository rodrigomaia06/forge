import { expect, test } from '@playwright/test';

// A session logged before the duplicate catalogue entries were merged still names the retired
// Kinetic id. Opening the kept exercise must show it as a previous session.
test('history logged under a merged duplicate shows under the kept exercise', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    const session = (
      id: string,
      daysAgo: number,
      exerciseId: string,
      name: string,
      seconds: number,
    ) => ({
      id,
      name: id === 'merged-old' ? 'Old stairs' : 'New stairs',
      type: 'Cardio',
      startedAt: Date.now() - daysAgo * 86400000 - 3600000,
      completedAt: Date.now() - daysAgo * 86400000,
      exercises: [
        {
          id: `${id}-block`,
          exerciseId,
          name,
          trackingType: 'duration',
          exerciseSnapshot: {
            id: exerciseId,
            name,
            trackingType: 'duration',
            catalogueVersion: 7,
            primaryMuscle: 'quads',
          },
          sets: [
            {
              id: `${id}-set`,
              weight: '',
              reps: '',
              completed: true,
              measurements: [{ id: `${id}-m`, kind: 'duration', unit: 'sec', value: seconds }],
            },
          ],
        },
      ],
    });
    localStorage.setItem(
      '@forge/completed-workouts',
      JSON.stringify([
        session('merged-new', 1, 'stair-climber', 'Stair Climber', 900),
        session('merged-old', 5, 'kinetic-stairmaster', 'Stairmaster', 600),
      ]),
    );
    localStorage.setItem('@forge/active-workout', 'null');
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'History' }).click();
  await page.getByRole('button', { name: 'Open New stairs', exact: true }).click();
  await page.getByRole('button', { name: 'More options for Stair Climber' }).click();
  await page.getByRole('button', { name: 'Previous sessions', exact: true }).click();
  await expect(page.getByTestId('previous-session-card-merged-old')).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: testInfo.outputPath('merged-previous-sessions.png') });
});
