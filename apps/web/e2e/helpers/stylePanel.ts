import type { Page } from '@playwright/test';

/**
 * Someone who keeps the full style panel open (it starts closed: the toolbar
 * by the selection has the common changes). Call before opening the editor.
 */
export async function keepStylePanelOpen(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('mavisdraw:style-panel', '1'));
}
