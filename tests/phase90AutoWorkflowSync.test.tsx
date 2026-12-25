import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  compareAndStageWorkflowUpdates,
  validateWorkflowYamlContent
} from '../scripts/validate-workflow-sync.mjs';

describe('Phase 90 (Automatic deploy.yml Workflow Update from Uploaded ZIP with Validation, Safe Fallback & Re-Trigger)', () => {
  it('1. Validates the canonical scripts/deploy.workflow.yml cleanly and rejects malformed, tab-indented, short or stripped workflow files', () => {
    const validWf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(validateWorkflowYamlContent('deploy.yml', validWf).ok).toBe(true);

    // Rejects unexpectedly short / empty files
    const shortRes = validateWorkflowYamlContent('deploy.yml', 'name: Tiny\non: push\n');
    expect(shortRes.ok).toBe(false);
    expect(shortRes.errors.some((e) => e.includes('unexpectedly short'))).toBe(true);

    // Rejects tab characters
    const withTab = validWf.replace('  extract-test-deploy:', '\textract-test-deploy:');
    const tabRes = validateWorkflowYamlContent('deploy.yml', withTab);
    expect(tabRes.ok).toBe(false);
    expect(tabRes.errors.some((e) => e.includes('tab'))).toBe(true);

    // Rejects stripped/incomplete workflow (>200 non-whitespace chars) missing critical CI safety gates
    const stripped = [
      'name: Broken Minimal Workflow',
      'on:',
      '  push:',
      '    branches: [ main ]',
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - name: Placeholder step one with enough text to exceed two hundred non-whitespace characters cleanly',
      '        run: echo "missing backup, npm ci, typecheck, vitest, firebase-tools, wrangler and verify steps"'
    ].join('\n');
    expect(stripped.trim().length).toBeGreaterThanOrEqual(200);
    const stripRes = validateWorkflowYamlContent('deploy.yml', stripped);
    expect(stripRes.ok).toBe(false);
    expect(stripRes.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('2. Detects changed workflow files in staging, refuses to apply invalid YAML, and safely copies valid updates when apply=true', () => {
    const rootTmp = mkdtempSync(join(tmpdir(), 'df-wf-sync-'));
    const stageDir = join(rootTmp, 'stage');
    const targetDir = join(rootTmp, 'target');
    const validWf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');

    try {
      const oldWf = validWf.replace(/^name:.*$/m, 'name: DistributionFlow-ERP Previous Version CI/CD');
      expect(oldWf).not.toBe(validWf);
      rmSync(stageDir, { recursive: true, force: true });
      rmSync(targetDir, { recursive: true, force: true });
      const fsInit = compareAndStageWorkflowUpdates({ stageDir, targetDir, apply: false });
      expect(fsInit.ok).toBe(true);
      expect(fsInit.changedFiles).toEqual([]);

      const stageCheckDir = mkdtempSync(join(rootTmp, 'st-'));
      const targetCheckDir = mkdtempSync(join(rootTmp, 'tg-'));
      writeFileSync(join(targetCheckDir, 'deploy.yml'), oldWf, 'utf-8');
      writeFileSync(join(stageCheckDir, 'deploy.yml'), validWf, 'utf-8');

      // Dry-run detects change without overwriting target
      const dry = compareAndStageWorkflowUpdates({ stageDir: stageCheckDir, targetDir: targetCheckDir, apply: false });
      expect(dry.ok).toBe(true);
      expect(dry.changedFiles).toEqual(['deploy.yml']);
      expect(readFileSync(join(targetCheckDir, 'deploy.yml'), 'utf-8')).toBe(oldWf);

      // Apply=true copies validated file cleanly
      const applied = compareAndStageWorkflowUpdates({ stageDir: stageCheckDir, targetDir: targetCheckDir, apply: true });
      expect(applied.ok).toBe(true);
      expect(applied.changedFiles).toEqual(['deploy.yml']);
      expect(readFileSync(join(targetCheckDir, 'deploy.yml'), 'utf-8')).toBe(validWf);

      // Re-running shows zero changes (idempotent!)
      const second = compareAndStageWorkflowUpdates({ stageDir: stageCheckDir, targetDir: targetCheckDir, apply: true });
      expect(second.ok).toBe(true);
      expect(second.changedFiles).toEqual([]);
      expect(second.unchangedFiles).toEqual(['deploy.yml']);

      // Corrupt candidate MUST be blocked and target MUST remain untouched
      writeFileSync(join(stageCheckDir, 'deploy.yml'), 'name: Bad\n\ton: push', 'utf-8');
      const blocked = compareAndStageWorkflowUpdates({ stageDir: stageCheckDir, targetDir: targetCheckDir, apply: true });
      expect(blocked.ok).toBe(false);
      expect(readFileSync(join(targetCheckDir, 'deploy.yml'), 'utf-8')).toBe(validWf);
    } finally {
      rmSync(rootTmp, { recursive: true, force: true });
    }
  });

  it('3. Verifies deploy.workflow.yml wires WORKFLOW_SYNC_PAT with extraheader reset, validate-workflow-sync.mjs, clean retrigger handoff & safe fallback', () => {
    const wf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('WORKFLOW_SYNC_PAT');
    expect(wf).toContain('http.https://github.com/.extraheader=');
    expect(wf).toContain('scripts/validate-workflow-sync.mjs');
    expect(wf).toContain('workflow_retriggered=true');
    expect(wf).toContain("steps.backup_extract.outputs.workflow_retriggered != 'true'");
    expect(wf).toContain('npx vitest run --config vitest.config.ts');
    expect(wf).not.toContain('|| echo "::warning::');
  });
});
