import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { plate } from '../web/src/engraving.ts';

const out = process.env.PREVIEW_DIR ?? 'D:/Antigravity/Outputs/qorechain-cipher-brief/preview';
const executablePath =
  process.env.CHROME_PATH ?? 'D:/Codex/Tools/playwright-browsers/chromium-1243/chrome-win64/chrome.exe';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath, headless: true });
try {
  const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    }),
    errors = [],
    requests = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (req) => requests.push([req.method(), req.url()]));
  await page.goto('http://127.0.0.1:4188');
  await page.locator('#seal').waitFor();
  const capture = async (name, width, height) => {
    await page.setViewportSize({ width, height });
    await page.mouse.move(1, 1);
    await page.evaluate(() => {
      document.activeElement?.blur();
      window.scrollTo(0, 0);
    });
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `Overflow at ${width}`,
    );
    await page.screenshot({ path: path.join(out, name) });
  };
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').textContent(), 'Skip to workbench');
  await page.locator('#seal').click();
  await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('sealed'));
  await page.locator('.light.live').waitFor({ timeout: 20000 });
  await capture('ui-desktop-1440.png', 1440, 900);
  await capture('ui-desktop-1920.png', 1920, 1080);
  const event = page.waitForEvent('download');
  await page.locator('#export').click();
  const file = await event;
  const binary = await readFile(await file.path());
  const bundle = JSON.parse(binary);
  assert.equal(bundle.recipients.length, 3);
  assert(!binary.toString().includes('Treasury Migration'));
  await page.locator('#nav1').click();
  await page.locator('#decrypt').click();
  assert((await page.locator('.opened').innerText()).includes('Treasury Migration'));
  for (const [index, code] of [
    'TAMPER_DETECTED',
    'RECIPIENT_NOT_AUTHORIZED',
    'KEY_CARD_SIGNATURE_INVALID',
    'KEY_ROTATED_UNREADABLE',
  ].entries()) {
    await page.locator(`[data-probe="${index}"]`).click();
    assert.equal(await page.locator('.trace code').textContent(), code);
  }
  await capture('ui-probes-1440.png', 1440, 900);
  await page.locator('#persona').selectOption('3');
  await page.locator('#decrypt').click();
  assert.equal(await page.locator('.opened').count(), 0);
  assert.match(await page.locator('#notice').textContent(), /RECIPIENT_NOT_AUTHORIZED/);
  await page.locator('summary').click();
  await page
    .locator('#import')
    .setInputFiles({ name: 'dispatch.qseal.json', mimeType: 'application/json', buffer: binary });
  await page.waitForFunction(() => document.querySelector('#notice').textContent.includes('imported'));
  await page.locator('#nav2').click();
  await page.locator('#account').click();
  await page.waitForFunction(() =>
    document.querySelector('.instrument').textContent.includes('not registered'),
  );
  await page.locator('#wallet').click();
  assert.match(await page.locator('.instrument').textContent(), /QoreX not detected/);
  await page.locator('#rotate').click();
  assert.match(await page.locator('[data-card="0"]').innerText(), /v2/);
  await capture('ui-registry-1440.png', 1440, 900);
  await page.locator('#nav0').click();
  await page.locator('#seal').click();
  await page.locator('#nav1').click();
  await page.locator('#persona').selectOption('0');
  await page.locator('#decrypt').click();
  assert.equal(await page.locator('.opened').count(), 1);
  await page.locator('#nav0').click();
  for (const choice of await page.locator('[name=recipient]').all()) await choice.uncheck();
  await page.locator('#seal').click();
  assert.match(await page.locator('#notice').textContent(), /RECIPIENT_LIST_INVALID/);
  for (const choice of await page.locator('[name=recipient]').all()) await choice.check();
  await page
    .locator('#file')
    .setInputFiles({ name: 'test.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([0, 255]) });
  await page.locator('#remove').waitFor();
  await page.locator('#seal').click();
  await page.locator('#nav1').click();
  await page.locator('#decrypt').click();
  const attachment = page.waitForEvent('download');
  await page.locator('#savefile').click();
  assert.deepEqual(await readFile(await (await attachment).path()), Buffer.from([0, 255]));
  await page.locator('#nav0').click();
  await page.locator('#remove').click();
  await page.locator('#seal').click();
  await capture('ui-mobile-390.png', 390, 844);
  for (const index of [1, 2]) {
    await page.locator('#nav' + index).click();
    assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth));
  }
  await page.route('**/api/chain', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' }),
  );
  await page.locator('#chain').click();
  await page.waitForFunction(() =>
    document.querySelector('.instrument').textContent.includes('Live telemetry unavailable'),
  );
  assert(await page.locator('#rotate').isEnabled());
  assert.deepEqual(errors, []);
  assert(
    requests.every(
      ([method, url]) =>
        method === 'GET' && (url.startsWith('http://127.0.0.1:4188/') || url.startsWith('blob:')),
    ),
  );
  const feature = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await feature.setContent(
    `<!doctype html><meta charset="utf-8"><style>
      *{box-sizing:border-box}
      body{margin:0;will-change:opacity;background:linear-gradient(105deg,#090B10,#11151E);color:#F1F5F9;font-family:Segoe UI,Arial,sans-serif}
      .print{margin:28px;height:664px;border:1px solid #4B5563;padding:40px 48px;position:relative;overflow:hidden}
      .top,.foot{font:15px Consolas,monospace;letter-spacing:2px;color:#CBD5E1;display:flex;align-items:center;justify-content:space-between}
      .top{border-bottom:1px solid #4B5563;padding-bottom:18px}
      .line{display:inline-block;width:34px;margin-right:10px;border-top:2px solid #3B82F6;vertical-align:middle}
      .brand{font:72px Georgia,serif;letter-spacing:-4px;margin:62px 0 18px}
      .claim{font:54px/1.04 Georgia,serif;letter-spacing:-2px;width:560px}
      .claim em,.tag{color:#60A5FA}
      .desc{font-size:20px;line-height:1.5;color:#CBD5E1;width:445px;margin-top:22px}
      .engraving{position:absolute;right:-32px;top:166px;width:720px;height:340px}
      .foot{position:absolute;bottom:34px;left:48px;right:48px;border-top:1px solid #4B5563;padding-top:18px;font-size:14px;letter-spacing:1px}
    </style><div class="print"><div class="top"><span><i class="line"></i>DISPATCH ATELIER</span><span>QORECHAIN / ENCRYPTED APPS</span></div><div class="brand">CipherBrief</div><div class="claim">A sealed dossier.<br><em>Only named recipients.</em></div><p class="desc">Confidential dispatches sealed and signed on the client, with keys bound to QoreChain addresses.</p>${plate()}<div class="foot"><span>ML-KEM-1024 &nbsp; / &nbsp; ML-DSA-87</span><span class="tag">DIANA TESTNET &nbsp; · &nbsp; PLATE 01</span></div></div>`,
  );
  await feature.screenshot({ path: path.join(out, 'featured-1280x720.png') });
  await writeFile(
    path.join(out, 'browser-qa.json'),
    JSON.stringify(
      {
        checked: new Date().toISOString(),
        contract:
          'Local diplomatic workbench; high contrast, browser-only keys, no mobile horizontal overflow.',
        targetViewports: ['1440x900', '1920x1080', '390x844'],
        accessibility: {
          status: 'pass',
          evidence:
            'Keyboard Tab reached the visible skip link; forms, navigation and persona worked via accessible controls.',
        },
        responsive: {
          status: 'pass',
          evidence: 'Measured scrollWidth <= viewport for all captures and all three mobile views.',
        },
        contentStates: {
          loading: {
            status: 'pass',
            evidence: 'Waited for local identity creation and network lookup before exercising views.',
          },
          empty: { status: 'pass', evidence: 'Empty recipient selection rejected with a visible error.' },
          error: { status: 'pass', evidence: 'Forced unavailable telemetry; the registry remained usable.' },
          partial: {
            status: 'pass',
            evidence: 'Unregistered session address shows no PQ or KEM bindings alongside real balance.',
          },
          success: {
            status: 'pass',
            evidence:
              'Verified sealed export, byte-exact attachment round trip, rotate/reseal and four rejection probes.',
          },
          permission: {
            status: 'pass',
            evidence: 'Unauthorized persona saw no plaintext; absence of wallet reported explicitly.',
          },
        },
        renderedEvidence: [
          {
            viewport: '1440x900',
            artifact: 'ui-desktop-1440.png',
            observation: 'Populated three-slot sealed receipt.',
          },
          {
            viewport: '1920x1080',
            artifact: 'ui-desktop-1920.png',
            observation: 'Wide composition with the same wrapped recipients.',
          },
          {
            viewport: '390x844',
            artifact: 'ui-mobile-390.png',
            observation: 'Single-column composition with no horizontal scrolling.',
          },
        ],
        pageErrors: errors,
        nonGetRequests: requests.filter(([method]) => method !== 'GET').length,
      },
      null,
      2,
    ),
  );
  console.log(`Browser checks passed; previews: ${out}`);
} finally {
  await browser.close();
}
