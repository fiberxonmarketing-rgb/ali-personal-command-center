const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto('http://127.0.0.1:4173', { waitUntil: 'load', timeout: 30000 });
    const nav = await page.locator('#nav button[data-page]').evaluateAll(nodes => nodes.map(n => n.dataset.page));
    if (nav.length < 10) throw new Error('Expected all workspace sections in navigation');
    for (const key of nav) {
      await page.locator('#nav button[data-page="' + key + '"]').click();
      await page.waitForTimeout(40);
      const active = await page.locator('#page-' + key).evaluate(el => el.classList.contains('active'));
      if (!active) throw new Error('Navigation did not activate section: ' + key);
    }
    await page.locator('#nav button[data-page="overview"]').click();
    await page.locator('#quickAdd').click();
    await page.locator('.quick-menu.open [data-add="task"]').click();
    await page.waitForTimeout(50);
    const modalOpen = await page.locator('#modalBack').evaluate(el => el.classList.contains('open'));
    if (!modalOpen) throw new Error('Quick Add task did not open its form');
    await page.locator('#modalCancel').click();
    await page.locator('#nav button[data-page="data"]').click();
    if (!(await page.locator('#page-data').evaluate(el => el.classList.contains('active')))) throw new Error('Import / Export section failed');
    if (errors.length) throw new Error('Browser runtime errors: ' + errors.join(' | '));
    console.log('PASS: ' + nav.length + ' sections navigate; task form opens/closes; Import/Export opens; no page errors.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
