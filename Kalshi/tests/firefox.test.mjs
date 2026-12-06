import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { firefox } from 'playwright';

test('bundled foundation starts offline in Firefox without page mutation', async () => {
  const source=await readFile(new URL('../dist/Kalshi.user.js',import.meta.url),'utf8');
  const master=JSON.parse(await readFile(new URL('../data/cbb-team-crosswalk.json',import.meta.url),'utf8'));
  const browser=await firefox.launch({headless:true});
  try {
    const context=await browser.newContext({offline:true});
    const page=await context.newPage();
    await page.setContent('<main id="fixture">CBB</main>');
    const before=await page.content();
    const errors=[];
    const requests=[];
    const messages=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>requests.push(r.url()));
    page.on('console',m=>messages.push(m.text()));
    await page.addScriptTag({content:source});
    assert.equal(errors.length,0);
    assert.equal(requests.length,0);
    assert.ok(messages.some(m=>m.includes('Team crosswalk ready: '+Object.keys(master.teams).length)));
    assert.equal(await page.locator('main').textContent(),'CBB');
    // Playwright injects a script element; only that element may differ.
    await page.locator('script').evaluateAll(elements=>elements.forEach(e=>e.remove()));
    assert.equal(await page.content(),before);
  } finally { await browser.close(); }
});
