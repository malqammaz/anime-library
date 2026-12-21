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
    await page.addInitScript(() => {
      window.calls=[];
      window.fetch = async (url,init) => {
        if(url.endsWith('/admin-sync')){
          const {action,id}=JSON.parse(init.body);
          window.calls.push([action,id]);
          return Response.json(action==='latest'?{status:'empty'}:
            action==='start'?{id:77,status:'queued'}:{id,status:'completed',conclusion:'success'});
        }
        return Response.json(url.includes('/token?')
        ? {access_token:'fixture',refresh_token:'refresh',expires_in:3600}
        : {revision:1,pending:0,requests:0,reports:[],backups:[],
           anime:[{title:'Anime'.repeat(35),numbers:['1','2'],id:1,sources:{}}]});
      };
    });
    await page.goto('https://example.org/frontend/admin.html');
    await page.fill('#email','test@example.org');
    await page.fill('#password','fixture');
    await page.click('#login .primary');
    await page.waitForSelector('#stats button');
    await page.reload();
    await page.waitForSelector('#stats button');
    await page.clock.install();
    await page.click('#startJob');
    await page.waitForFunction(()=>document.querySelector('#jobState').textContent.includes('77'));
    await page.clock.fastForward(5100);
    await page.waitForFunction(()=>document.querySelector('#jobState').textContent.includes('نجحت'));
    await page.clock.fastForward(15000);
    assert.deepEqual(await page.evaluate(()=>window.calls),[['latest',undefined],['start',undefined],['status',77]]);
    await page.click('[data-page="2"]');
    await page.waitForSelector('#sync');
    await page.click('[data-page="1"]');
    await page.selectOption('#filter','missing');
    assert.equal(await page.locator('article').count(),0);
    await page.selectOption('#filter','ongoing');
    await page.click('article .bar button:nth-child(3)');
    await page.fill('#retryNumber','٣');
    await page.click('#retryCancel');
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
      await page.click('[data-tab="schedule"]');
      await fits('#editor');
      await page.click('[data-tab="sources"]');
      await page.fill('#anime4up','https://example.org/' + 'x'.repeat(200));
      await page.click('#dismiss');
      await page.click('.removal summary');
    }
    await page.click('[data-page="3"]');
    await page.click('#logout');
    assert.equal(await page.evaluate(()=>localStorage.getItem('anime.admin.session.v1')),null);
  } finally { await browser.close(); }
});
