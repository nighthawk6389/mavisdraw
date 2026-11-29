import type { Locator } from '@playwright/test';

/** Pick an option in one of the app's dropdowns (components/ui/Select.tsx), as a person would. */
export async function choose(select: Locator, option: string): Promise<void> {
  await select.click();
  await select
    .page()
    .getByRole('listbox')
    .getByRole('option', { name: option, exact: true })
    .click();
}
