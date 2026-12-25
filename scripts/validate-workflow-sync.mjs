import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIRED_DEPLOY_MARKERS = [
  'extract-test-deploy:',
  'backup_extract',
  'npm ci',
  'npm run typecheck',
  'vitest',
  'firebase-tools',
  'wrangler',
  'verify-live-deployments.mjs'
];

export function validateWorkflowYamlContent(fileName, content) {
  const errors = [];
  if (typeof content !== 'string' || content.trim().length < 200) {
    errors.push(`${fileName}: workflow content is empty or unexpectedly short.`);
    return { ok: false, errors };
  }
  if (content.includes('\t')) {
    errors.push(`${fileName}: contains tab characters (YAML requires spaces).`);
  }
  if (!/^name:\s+\S+/m.test(content)) {
    errors.push(`${fileName}: missing top-level "name:" key.`);
  }
  if (!/^on:\s*$/m.test(content) && !/^on:\s+\S+/m.test(content)) {
    errors.push(`${fileName}: missing top-level "on:" trigger key.`);
  }
  if (!/^jobs:\s*$/m.test(content)) {
    errors.push(`${fileName}: missing top-level "jobs:" key.`);
  }
  if (fileName === 'deploy.yml') {
    for (const marker of REQUIRED_DEPLOY_MARKERS) {
      if (!content.includes(marker)) {
        errors.push(`${fileName}: missing required safety/pipeline marker "${marker}".`);
      }
    }
    if (content.includes('|| echo "::warning::')) {
      errors.push(`${fileName}: must not suppress critical failures with "|| echo ::warning::".`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function compareAndStageWorkflowUpdates(options) {
  const stageDir = resolve(options.stageDir);
  const targetDir = resolve(options.targetDir);
  const apply = Boolean(options.apply);

  const changedFiles = [];
  const unchangedFiles = [];
  const errors = [];

  if (!existsSync(stageDir)) {
    return { ok: true, changedFiles, unchangedFiles, errors };
  }

  const candidates = readdirSync(stageDir)
    .filter((f) => f.endsWith('.yml') || f.endsWith('.yaml'))
    .sort();

  const validatedPairs = [];
  for (const fileName of candidates) {
    const srcPath = join(stageDir, fileName);
    const dstPath = join(targetDir, fileName);
    const nextContent = readFileSync(srcPath, 'utf-8');
    const check = validateWorkflowYamlContent(fileName, nextContent);
    if (!check.ok) {
      errors.push(...check.errors);
      continue;
    }
    const prevContent = existsSync(dstPath) ? readFileSync(dstPath, 'utf-8') : null;
    if (prevContent !== nextContent) {
      changedFiles.push(fileName);
      validatedPairs.push({ srcPath, dstPath, fileName });
    } else {
      unchangedFiles.push(fileName);
    }
  }

  if (errors.length > 0) {
    return { ok: false, changedFiles: [], unchangedFiles, errors };
  }

  if (apply && validatedPairs.length > 0) {
    mkdirSync(targetDir, { recursive: true });
    for (const pair of validatedPairs) {
      copyFileSync(pair.srcPath, pair.dstPath);
    }
  }

  return { ok: true, changedFiles, unchangedFiles, errors: [] };
}

function runCli() {
  const args = process.argv.slice(2);
  let stageDir = '';
  let targetDir = '.github/workflows';
  let apply = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--stage-dir' && args[i + 1]) {
      stageDir = args[++i];
    } else if (args[i] === '--target-dir' && args[i + 1]) {
      targetDir = args[++i];
    } else if (args[i] === '--apply') {
      apply = true;
    }
  }

  if (!stageDir) {
    console.error('Usage: node scripts/validate-workflow-sync.mjs --stage-dir <dir> [--target-dir .github/workflows] [--apply]');
    process.exit(1);
  }

  const result = compareAndStageWorkflowUpdates({ stageDir, targetDir, apply });
  process.stdout.write(`${JSON.stringify(result)}\n`);
  if (!result.ok) {
    for (const err of result.errors) {
      console.error(`::error::Workflow auto-sync validation failed: ${err}`);
    }
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runCli();
}
