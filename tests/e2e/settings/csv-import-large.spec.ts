import { expect, test } from '@playwright/test';

const header =
  'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe';
const exercises = ['Mystery Lift A', 'Mystery Lift B', 'Mystery Lift C', 'Mystery Lift D'];
const sessions = 250;
const setsPerExercise = 5;

function largeHistory() {
  const rows: string[] = [];
  for (let day = 0; day < sessions; day++) {
    const date = new Date(Date.UTC(2020, 0, 1 + day)).toISOString().slice(0, 10);
    for (const exercise of exercises)
      for (let set = 0; set < setsPerExercise; set++)
        rows.push(
          `Day ${day},${date} 08:00:00,${date} 09:00:00,,${exercise},,,${set},normal,${40 + set},8,,,`,
        );
  }
  return `${header}\n${rows.join('\n')}`;
}

test('a 5 000-set import stays responsive from review to saved result', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __maxFrameGap: number };
    w.__maxFrameGap = 0;
    let last = performance.now();
    const tick = (now: number) => {
      w.__maxFrameGap = Math.max(w.__maxFrameGap, now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Backup & Export', exact: true }).click();
  await page.getByRole('button', { name: 'Import from another app', exact: true }).click();
  // Measure only after navigation settles so page load is not counted.
  await page.evaluate(() => ((window as unknown as { __maxFrameGap: number }).__maxFrameGap = 0));
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Hevy', exact: true }).click();
  const started = Date.now();
  await (
    await chooser
  ).setFiles({ name: 'large.csv', mimeType: 'text/csv', buffer: Buffer.from(largeHistory()) });
  const next = page.getByRole('button', { name: 'Continue CSV import', exact: true });
  await expect(next).toBeVisible();
  expect(Date.now() - started).toBeLessThan(10_000);
  await next.click();
  for (const name of exercises) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: `Keep “${name}” as custom`, exact: true }).click();
  }
  await next.click();
  const review = page.getByRole('button', { name: `Review ${sessions} workouts`, exact: true });
  await expect(review).toBeVisible();
  expect(await page.getByRole('checkbox').count()).toBeLessThan(sessions / 2);
  await review.click();
  await page.getByRole('button', { name: 'Import workouts', exact: true }).click();
  await expect(page.getByText('Import complete', { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() =>
      (
        JSON.parse(localStorage.getItem('@forge/completed-workouts') ?? '[]') as {
          exercises: { sets: unknown[] }[];
        }[]
      ).reduce((n, w) => n + w.exercises.reduce((m, e) => m + e.sets.length, 0), 0),
    ),
  ).toBe(sessions * exercises.length * setsPerExercise);
  expect(
    await page.evaluate(() => (window as unknown as { __maxFrameGap: number }).__maxFrameGap),
  ).toBeLessThan(2_000);
});
