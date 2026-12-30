/**
 * Starts the built app against synthetic files and walks through it.
 * Usage: pnpm build && pnpm test:e2e [screenshot directory]
 * Set POKERVISION_EXE to test a packaged app instead of the build output.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cashHands } from './generate.mjs';

const root = resolve(import.meta.dirname, '../..');
const desktop = join(root, 'apps/desktop');
const require = createRequire(join(desktop, 'package.json'));
const { _electron } = require('playwright');
const shots = process.argv[2];
const packaged = process.env.POKERVISION_EXE && resolve(process.env.POKERVISION_EXE);
const dir = mkdtempSync(join(tmpdir(), 'pokervision-e2e-'));
const history = join(dir, 'HandHistory');
mkdirSync(history);
const place = (name, content) => {
  writeFileSync(join(history, name), content);
  const t = Date.now() / 1000 - 60;
  utimesSync(join(history, name), t, t);
};
const day = Date.UTC(2026, 11, 1, 19);
for (let i = 0; i < 12; i++) {
  place(`HH ${i}.txt`, cashHands({ count: 45 + ((i * 17) % 60), startAt: day + i * 2 * 86_400_000, table: ['Halley', 'Aludra III', 'Donati'][i % 3], bb: i % 4 === 3 ? 25 : 10, firstId: 250_000_000_000 + i * 1000 }));
}
for (const f of ['cash.txt', 'tournament.txt', 'zoom-run-twice.txt', 'malformed.txt']) {
  copyFileSync(join(root, 'tests/fixtures', f), join(history, f));
  utimesSync(join(history, f), 1, 1);
}

const launch = () => _electron.launch({
  executablePath: packaged || require('electron'),
  args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--user-data-dir=${join(dir, 'data')}`, ...(packaged ? [] : [desktop])],
});
let app, page;
const problems = [];
async function open() {
  app = await launch();
  page = await app.firstWindow();
  page.setDefaultTimeout(8_000);
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.setViewportSize({ width: 1320, height: 860 });
}
await open();
const shot = async (name) => shots && (mkdirSync(shots, { recursive: true }), await page.screenshot({ path: join(shots, `${name}.png`) }));
const nav = (name) => page.getByRole('navigation').getByRole('link', { name }).click();
const heading = (name) => page.getByRole('heading', { name, level: 1 }).waitFor();

let fake;
try {
  await page.getByText('Choose your hand history folder').waitFor();
  await shot('01-welcome');
  await nav('Settings');
  await page.getByLabel('Hand history folder').fill(join(dir, 'missing'));
  await page.getByRole('button', { name: 'Save folder' }).click();
  await page.getByText('This folder does not exist').waitFor();
  await page.getByLabel('Hand history folder').fill(history);
  await page.getByRole('button', { name: 'Save folder' }).click();
  await page.getByText('Up to date').waitFor({ timeout: 30_000 });
  await shot('02-settings');

  await nav('Dashboard');
  await page.getByText('Recent sessions').waitFor();
  await shot('03-dashboard');

  await nav('Sessions');
  await heading('Sessions');
  await shot('04-sessions');
  const before = await page.getByRole('row').count();
  await page.getByRole('checkbox').nth(0).click();
  await page.getByRole('checkbox').nth(1).click();
  await page.getByRole('button', { name: 'Merge 2 sessions' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Merge sessions' }).click();
  await page.getByText('Sessions merged').waitFor();
  await page.waitForFunction((n) => document.querySelectorAll('tr').length === n - 1, before);

  await page.getByRole('row').nth(1).getByRole('link').click();
  await page.getByRole('button', { name: 'Rename' }).click();
  await page.getByLabel('Session name').fill('Holiday grind');
  await page.getByRole('button', { name: 'Save name' }).click();
  await heading('Holiday grind');
  await page.getByRole('button', { name: 'Session boundary' }).nth(5).click();
  await page.getByRole('menuitem', { name: /^Split/ }).click();
  await page.getByText('Session split').waitFor();
  await shot('05-session');

  await nav('Hands');
  await heading('Hands');
  await page.getByLabel('Search').fill('24000000000');
  await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 3);
  await shot('06-hands');
  await page.getByRole('row').nth(1).getByRole('link').click();
  await heading('Hand 240000000003');
  await page.keyboard.press('End');
  await page.getByText('wins $18.10 from the main pot').first().waitFor();
  await shot('07-hand');

  await nav('Tournaments');
  await page.getByText('2nd').waitFor();
  await page.getByRole('row').nth(1).getByRole('link').click();
  await heading('Tournament 3700000001');
  await shot('08-tournament');

  await nav('Analysis');
  await page.getByText('By position').waitFor();
  await shot('09-analysis');

  await nav('Imports');
  await page.getByText('Hands that could not be read (4)').waitFor();
  await shot('10-imports');

  // A harmless process with the PokerStars name must close the app, and keep it from starting.
  // It is a copy of the Node.js executable that only waits.
  const fakeName = join(dir, 'PokerStars.exe');
  copyFileSync(process.execPath, fakeName);
  chmodSync(fakeName, 0o755);
  const closed = app.waitForEvent('close', { timeout: 20_000 });
  fake = spawn(fakeName, ['-e', 'setTimeout(() => {}, 120000)']);
  await closed;
  place('later.txt', cashHands({ count: 5, startAt: day + 40 * 86_400_000, table: 'Later', firstId: 260_000_000_000 }));
  const second = await launch().catch(() => null);
  if (second) {
    const opened = await second.firstWindow({ timeout: 6_000 }).then(() => true, () => false);
    await second.close().catch(() => {});
    assert.equal(opened, false, 'The app must not open while PokerStars is running');
  }
  const gone = new Promise((done) => fake.once('exit', done));
  fake.kill();
  await gone;

  // Hands saved while the app was closed are picked up at the next start.
  await open();
  await page.getByText('Up to date').waitFor({ timeout: 30_000 });
  await nav('Hands');
  await page.getByRole('cell', { name: 'Later' }).first().waitFor();
  const online = await page.evaluate(() => fetch('https://example.com').then(() => true, () => false));
  assert.equal(online, false, 'The app must not reach the network');
  // The blocked request above is reported by the console on purpose.
  assert.deepEqual(problems.filter((p) => !/example\.com|ERR_BLOCKED|Failed to load resource/.test(p)), []);
  console.log('Smoke test passed');
} catch (error) {
  await shot('failure');
  console.error(problems.join('\n'));
  throw error;
} finally {
  fake?.kill();
  await app.close().catch(() => {});
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
