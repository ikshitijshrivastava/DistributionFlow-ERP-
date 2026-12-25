import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  compareAndStageWorkflowUpdates,
  validateWorkflowYamlContent
} from '../scripts/validate-workflow-sync.mjs';

describe('Phase 90 (Automatic deploy.yml Workflow Update from Uploaded ZIP with Validation, Safe Fallback & Re-Trigger)', () => {
  it('1. Validates the canonical scripts/deploy.workflow.yml cleanly and rejects malformed, tab-indented or stripped workflow files', () => {
    const validWf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(validateWorkflowYamlContent('deploy.yml', validWf).ok).toBe(true);

    // Rejects tab characters
    const withTab = validWf.replace('  extract-test-deploy:', '\textract-test-deploy:');
    const tabRes = validateWorkflowYamlContent('deploy.yml', withTab);
    expect(tabRes.ok).toBe(false);
    expect(tabRes.errors.some((e) => e.includes('tab'))).toBe(true);

    // Rejects stripped/incomplete workflow missing critical CI gates
    const stripped = 'name: Broken\non:\n  push:\njobs:\n  build:\n    runs-on: ubuntu-latest\n' + ' '.repeat(220);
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
      // Seed target with an older version of deploy.yml and stage with the newer version
      const oldWf = validWf.replace('v90 CI/CD', 'v89 CI/CD');
      rmSync(stageDir, { recursive: true, force: true });
      rmSync(targetDir, { recursive: true, force: true });
      const fsInit = compareAndStageWorkflowUpdates({ stageDir, targetDir, apply: false });
      expect(fsInit.ok).toBe(true);
      expect(fsInit.changedFiles).toEqual([]);

      // Write stage & target using Node fs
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

  it('3. Verifies deploy.workflow.yml wires WORKFLOW_SYNC_PAT, validate-workflow-sync.mjs, clean retrigger handoff & safe fallback', () => {
    const wf = readFileSync(resolve(process.cwd(), 'scripts/deploy.workflow.yml'), 'utf-8');
    expect(wf).toContain('WORKFLOW_SYNC_PAT');
    expect(wf).toContain('scripts/validate-workflow-sync.mjs');
    expect(wf).toContain('workflow_retriggered=true');
    expect(wf).toContain("steps.backup_extract.outputs.workflow_retriggered != 'true'");
    expect(wf).toContain('Run 97 Unit');
    expect(wf).not.toContain('|| echo "::warning::');
  });
});
