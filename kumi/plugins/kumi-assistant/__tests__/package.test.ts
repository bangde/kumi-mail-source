// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { extractPlugin } from '@/lib/plugin-validator';

it('packs into a ZIP that the plugin installer accepts', async () => {
  const path = execFileSync('node', ['dev/build-plugin.mjs', 'kumi-assistant'], { encoding: 'utf8' }).trim();
  const result = await extractPlugin(new File([readFileSync(path)], 'kumi-assistant.zip'));
  expect(result.errors).toEqual([]);
  expect(result.manifest).toMatchObject({ id: 'kumi-assistant', apiPostPaths: ['/api/kumi-assistant'] });
}, 30_000);
