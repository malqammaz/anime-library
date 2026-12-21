import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const chrome = '/usr/bin/google-chrome';
test('admin cards and dialogs fit mobile screens', {skip: !process.env.GITHUB_ACTIONS && !existsSync(chrome)}, async () => {
  const browser = await chromium.launch({executablePath: chrome});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const files = ['frontend/admin.html','frontend/admin.js','frontend/admin.css','supabase-client.js'];
    await page.route('**/*', route => {
      const path = new URL(route.request().url()).pathname.slice(1);
      if (!files.includes(path)) return route.abort();
      return route.fulfill({path});
    });
    await page.goto('https://example.org/frontend/admin.html');
    await page.evaluate(() => {
      window.fetch = async url => Response.json(url.includes('/token?')
        ? {access_token:'fixture',expires_in:60}
        : {revision:1,pending:0,requests:0,reports:[],backups:[],
           anime:[{title:'Anime'.repeat(35),numbers:['1','2'],id:1,sources:{}}]});
    });
    await page.fill('#email','test@example.org');
    await page.fill('#password','fixture');
    await page.click('#login .primary');
    await page.waitForSelector('article');
    for (const width of [320,360,390,412,600,768,1280]) {
      await page.setViewportSize({width,height:680});
      const fits = async selector => assert.ok(await page.$eval(selector,
        el => el.scrollWidth <= el.clientWidth + 1), width + ' ' + selector);
      await page.click('.removal summary');
      await fits('html');
      await fits('article');
      await page.click('.danger');
      await fits('dialog');
      await page.click('#cancel');
      await page.click('article .bar button');
      await fits('#editor');
      await page.fill('#anime4up','https://example.org/' + 'x'.repeat(200));
      await page.click('#dismiss');
      await page.click('.removal summary');
    }
  } finally { await browser.close(); }
});
