import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('security overrides preserve mobile image generation, Xcode parsing and archive extraction', async t => {
  const require = createRequire(import.meta.url);
  const assetsRequire = createRequire(require.resolve('@capacitor/assets'));
  const cliRequire = createRequire(require.resolve('@capacitor/cli'));
  const sharp = assetsRequire('sharp');
  const xcode = cliRequire('xcode');
  const tar = cliRequire('tar');
  const directory = await mkdtemp(join(tmpdir(), 'smart-cart-tooling-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const icon = await sharp(resolve('public/icon-192.png')).resize(32, 32).png().toBuffer();
  assert.equal((await sharp(icon).metadata()).width, 32);
  const project = xcode.project(resolve('ios/App/App.xcodeproj/project.pbxproj'));
  project.parseSync();
  assert.match(project.generateUuid(), /^[0-9A-F]{24}$/);
  await writeFile(join(directory, 'sample.txt'), 'safe');
  const archive = join(directory, 'sample.tar');
  await tar.c({ file: archive, cwd: directory }, ['sample.txt']);
  await tar.x({ file: archive, cwd: directory });
  assert.equal(await readFile(join(directory, 'sample.txt'), 'utf8'), 'safe');
});
