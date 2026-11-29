import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Architectural gate (mirrors verify.ps1 ARCH-CLIENT):
 * /domain must never import react, three, @react-three/*, @tauri-apps/*
 * or zustand — keeping the core framework-free per AGENTS.md invariant 1.
 */
const FORBIDDEN = /from\s+['"](react|three|@react-three\/|@tauri-apps\/|zustand)/;
const DOMAIN_DIR = join(import.meta.dirname, '..', 'domain');

function collectTsFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return collectTsFiles(full);
    return /\.tsx?$/.test(entry) ? [full] : [];
  });
}

describe('domain boundary', () => {
  it('has no forbidden framework imports', () => {
    const files = collectTsFiles(DOMAIN_DIR);
    expect(files.length).toBeGreaterThan(0);

    const violations = files.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .map((line, i) => ({ file, line: i + 1, text: line.trim() }))
        .filter((l) => FORBIDDEN.test(l.text))
        .map((l) => `${l.file}:${l.line} -> ${l.text}`),
    );

    expect(violations).toEqual([]);
  });
});
