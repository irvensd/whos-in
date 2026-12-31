import { chromium } from 'playwright';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15000);
  page.on('response', response => {
    if (response.status() >= 400) console.error(response.status(), new URL(response.url()).pathname);
  });
  page.on('pageerror', error => console.error(error));
  const origin = 'http://127.0.0.1:8789';
  const welcome = page.getByText('Games, replies, and court fees for your pickleball group.', { exact: true });
  for (const path of ['/', '/sign-in']) {
    await page.goto(origin + path);
    await welcome.waitFor();
    if (await page.getByPlaceholder('you@example.com').isVisible()) throw new Error('Unexpected sign-in form');
  }
  await page.getByText('Sign in', { exact: true }).filter({ visible: true }).first().click();
  await page.getByPlaceholder('you@example.com').waitFor();
  await page.goBack();
  await welcome.waitFor();
  await page.getByText('Create account', { exact: true }).filter({ visible: true }).first().click();
  await page.getByPlaceholder('Jordan Smith').fill('Test Organizer');
  await page.getByPlaceholder('you@example.com').fill('organizer@example.com');
  await page.getByPlaceholder('Required').fill('Example-Game-42');
  await page.getByText('Create account', { exact: true }).last().click();
  await page.waitForURL('http://127.0.0.1:8789/');
  await page.goto('http://127.0.0.1:8789/new-group');
  await page.getByPlaceholder('Friday night pickleball').fill('Evening League');
  const groupCreated = page.waitForResponse(r =>
    r.url() === origin + '/api/groups' && r.request().method() === 'POST');
  await page.getByText('Create group', { exact: true }).last().click();
  await page.waitForURL('**/group/*');
  const { group } = await (await groupCreated).json();
  const guest = await browser.newPage();
  await guest.goto(origin + '/invite?code=' + encodeURIComponent(group.code));
  await guest.getByText('Join this group', { exact: true }).first().waitFor();
  await guest.getByPlaceholder('you@example.com').waitFor();
  await guest.close();
  const schedule = page.getByText('Schedule game', { exact: true }).filter({ visible: true }).first();
  await schedule.waitFor();
  await page.reload();
  await schedule.waitFor();
  await schedule.click();
  await page.getByText('Duration (minutes)', { exact: true }).filter({ visible: true }).first().waitFor();
} finally {
  await browser.close();
}
