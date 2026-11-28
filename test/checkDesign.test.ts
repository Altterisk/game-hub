import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const script = resolve(__dirname, '../scripts/check-design.mjs');
const dirs: string[] = [];

function site(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'hub-design-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ hubDesign: { prefix: 'demo', css: ['styles'], src: ['src'] } }));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

function check(dir: string, ...args: string[]): { code: number; out: string } {
  try {
    return { code: 0, out: execFileSync('node', [script, ...args], { cwd: dir, encoding: 'utf8' }) };
  } catch (e: any) {
    return { code: e.status, out: String(e.stdout) };
  }
}

afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe('hub-design-check', () => {
  it('passes a site that follows the contract', () => {
    const dir = site({
      'styles/site.css': ':root { --demo-glow: rgba(1, 2, 3, 0.5); }\n.demo-card { color: var(--hub-text); z-index: 2; }\n.hub-panel { padding: 4px; }\n',
      'src/a.tsx': "import { Box } from '@altterisk/game-hub/ui';\ncontainer.zIndex = 40;\n",
    });
    expect(check(dir)).toMatchObject({ code: 0 });
  });

  it('reports each broken rule with its line', () => {
    const dir = site({
      'styles/site.css': '.card { color: #fff; z-index: 1500; }\n@keyframes spin { to { opacity: 1; } }\n',
      'src/a.tsx': "import { Box } from '@chakra-ui/react';\nconst atlas = new TextureAtlas(text);\n<Box zIndex={1400} />\n",
    });
    const { code, out } = check(dir);
    expect(code).toBe(1);
    for (const rule of ['css-prefix', 'css-color', 'css-z-index', 'no-chakra', 'spine-atlas', 'z-index']) expect(out).toContain(rule);
    expect(out).toContain('src/a.tsx:2  spine-atlas');
  });

  it('honours design-allow and a baseline that only shrinks', () => {
    const dir = site({ 'src/a.ts': "// design-allow media-recorder\nnew MediaRecorder(s);\nnew MediaRecorder(t);\n" });
    expect(check(dir).code).toBe(1);
    expect(check(dir, '--write-baseline').code).toBe(0);
    expect(check(dir).code).toBe(0);
    writeFileSync(join(dir, 'src/a.ts'), 'new MediaRecorder(s);\nnew MediaRecorder(t);\n');
    expect(check(dir).code).toBe(1);
  });
});
