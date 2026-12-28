import { expect, test, type Page } from '@playwright/test';

const storedWorkouts = (page: Page) =>
  page.evaluate(() => localStorage.getItem('@forge/completed-workouts') ?? '');

async function openGeneral(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'General' }).click();
}

async function choose(page: Page, row: string, sheet: string, option: string): Promise<void> {
  await page.getByTestId(row).click();
  await page.getByTestId(sheet).getByText(option, { exact: true }).click();
  await expect(page.getByTestId(sheet)).toHaveCount(0);
}

test('interface and exercise languages change independently and survive a reload', async ({ page }) => {
  await openGeneral(page);
  const interfaceRow = page.getByTestId('interface-language-row');
  const exerciseRow = page.getByTestId('exercise-language-row');
  await expect(interfaceRow).toContainText('System');
  await expect(exerciseRow).toContainText('Same as interface');

  await choose(page, 'exercise-language-row', 'exercise-language-sheet', 'English');
  await expect(exerciseRow).toContainText('English');
  await expect(interfaceRow).toContainText('System');

  await choose(page, 'interface-language-row', 'interface-language-sheet', 'English');
  await choose(page, 'exercise-language-row', 'exercise-language-sheet', 'Same as interface');
  await expect(interfaceRow).toContainText('English');

  await page.reload();
  await openGeneral(page);
  await expect(interfaceRow).toContainText('English');
  await expect(exerciseRow).toContainText('Same as interface');
});

test.describe('on a Brazilian Portuguese phone', () => {
  test.use({ locale: 'pt-BR' });

  test('trains in European Portuguese, stores English and follows a language switch', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Iniciar treino' }).click();
    await page.getByTestId('dashboard-workout-source-chooser').getByRole('button', { name: 'Treino em branco' }).click();
    await page.getByRole('button', { name: 'Adicionar exercício', exact: true }).click();
    const picker = page.getByTestId('add-exercise-catalogue');
    await page.getByPlaceholder('Pesquisar exercícios').fill('supino com barra');
    await picker.getByTestId('exercise-selection-barbell-bench-press').first().click();
    await page.getByRole('button', { name: 'Confirmar exercícios selecionados' }).click();
    await expect(page.getByText('Supino com barra', { exact: true })).toBeVisible();

    await page.getByLabel('Kg da série 1').fill('60');
    await page.getByLabel('Reps da série 1').fill('8');
    await page.getByRole('checkbox', { name: 'Concluir série 1' }).click();
    await page.getByRole('button', { name: 'Terminar treino' }).click();
    const finish = page.getByTestId('finish-workout-sheet');
    await finish.getByRole('radio', { name: 'Apenas no histórico', exact: true }).click();
    await finish.getByRole('button', { name: /^Terminar (treino|com)/ }).click();

    await page.getByRole('tab', { name: 'Histórico' }).click();
    await expect(page.getByText('Supino com barra').first()).toBeVisible();
    const before = await storedWorkouts(page);
    expect(before).toContain('Barbell Bench Press');
    expect(before).not.toContain('Supino');

    // The history tab stays mounted while the language changes in another tab.
    await page.getByRole('tab', { name: 'Definições' }).click();
    await page.getByRole('button', { name: 'Geral' }).click();
    await choose(page, 'exercise-language-row', 'exercise-language-sheet', 'English');
    await page.getByRole('button', { name: 'Voltar às definições' }).click();
    await page.getByRole('tab', { name: 'Histórico' }).click();
    await expect(page.getByText('Barbell Bench Press').first()).toBeVisible();
    await expect(page.getByText('Supino com barra')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Definições' }).click();
    await page.getByRole('button', { name: 'Geral' }).click();
    await choose(page, 'interface-language-row', 'interface-language-sheet', 'English');
    await expect(page.getByTestId('interface-language-row')).toContainText('English');
    await page.getByRole('button', { name: 'Back to settings' }).click();
    await expect(page.getByRole('tab', { name: 'History' })).toBeVisible();
    expect(await storedWorkouts(page)).toBe(before);
  });
});
