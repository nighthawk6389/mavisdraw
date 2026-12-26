import type { Page } from '@playwright/test';

/** Choose something from the top bar's More menu (Import, Export, history, code). */
export async function fromMore(page: Page, item: string | RegExp): Promise<void> {
  await page.getByRole('button', { name: 'More', exact: true }).click();
  await page.getByRole('menu', { name: 'More' }).getByRole('menuitem', { name: item }).click();
}
