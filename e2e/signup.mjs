import { chromium } from 'playwright';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => console.error(error));
  await page.goto('http://127.0.0.1:8789/sign-in?mode=up');
  await page.getByPlaceholder('Jordan Smith').fill('Test Organizer');
  await page.getByPlaceholder('you@example.com').fill('organizer@example.com');
  await page.getByPlaceholder('Required').fill('Example-Game-42');
  await page.getByText('Create account', { exact: true }).last().click();
  await page.waitForURL('http://127.0.0.1:8789/');
  await page.goto('http://127.0.0.1:8789/new-group');
  await page.getByPlaceholder('Friday night pickleball').fill('Evening League');
  await page.getByText('Create group', { exact: true }).last().click();
  await page.getByText('Evening League', { exact: true }).first().waitFor();
  await page.reload();
  await page.getByText('Evening League', { exact: true }).first().waitFor();
} finally {
  await browser.close();
}
