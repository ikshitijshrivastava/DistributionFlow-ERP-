import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function readJsonIfExists(path) {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    return null;
  }
}

function normOutcome(raw) {
  const s = String(raw || 'not_run').toLowerCase().trim();
  if (s === 'success') return 'PASS';
  if (s === 'failure') return 'FAIL';
  if (s === 'cancelled') return 'CANCELLED';
  if (s === 'skipped') return 'SKIPPED';
  return 'NOT_RUN';
}

export function buildDeploymentReleaseReport(input) {
  const stages = {
    backupAndExtract: normOutcome(input.outcomes?.backupAndExtract),
    reproducibleInstall: normOutcome(input.outcomes?.reproducibleInstall),
    npmAudit: normOutcome(input.outcomes?.npmAudit),
    typecheck: normOutcome(input.outcomes?.typecheck),
    unitTests: normOutcome(input.outcomes?.unitTests),
    firestoreEmulator: normOutcome(input.outcomes?.firestoreEmulator),
    retailflowOfflineE2e: normOutcome(input.outcomes?.retailflowOfflineE2e),
    productionBuilds: normOutcome(input.outcomes?.productionBuilds),
    ...(input.outcomes?.b2bCloudWriteAudit !== undefined ? { b2bCloudWriteAudit: normOutcome(input.outcomes.b2bCloudWriteAudit) } : {}),
    ...(input.outcomes?.perfBenchmark !== undefined ? { perfBenchmark: normOutcome(input.outcomes.perfBenchmark) } : {}),
    ...(input.outcomes?.deployFirestoreRules !== undefined ? { deployFirestoreRules: normOutcome(input.outcomes.deployFirestoreRules) } : {}),
    deployDistributionFlow: normOutcome(input.outcomes?.deployDistributionFlow),
    deployRetailFlow: normOutcome(input.outcomes?.deployRetailFlow),
    verifyBothLiveSites: normOutcome(input.outcomes?.verifyBothLiveSites)
  };

  const liveAllPassed = Boolean(input.liveVerification?.allPassed);
  const requiredAllPassed =
    Object.values(stages).every((v) => v === 'PASS') && liveAllPassed;

  const failureReasons = [];
  for (const [k, v] of Object.entries(stages)) {
    if (v !== 'PASS') failureReasons.push(`Stage "${k}" status is ${v} (must be PASS).`);
  }
  if (!input.liveVerification) {
    failureReasons.push('Live dual-site verification report (live-deployment-verification.json) is missing.');
  } else if (!liveAllPassed) {
    failureReasons.push('One or both live production websites failed independent post-deploy verification.');
  }

  return {
    schema: 'DISTRIBUTIONFLOW_DEPLOYMENT_RELEASE_REPORT_V71',
    version: input.version || 'unknown',
    commitSha: input.commitSha || 'unknown',
    generatedAtIso: new Date().toISOString(),
    overallDeploymentStatus: requiredAllPassed ? 'SUCCESS' : 'FAILED_OR_INCOMPLETE',
    allGatesPassed: requiredAllPassed,
    backup: input.backupMeta ?? { backupBranch: 'N/A (no ZIP uploaded in this run)', zipFile: null },
    stages,
    liveVerification: input.liveVerification ?? null,
    unitTestsSummary: input.unitReport
      ? {
          passed: input.unitReport.numPassedTests ?? 0,
          failed: input.unitReport.numFailedTests ?? 0,
          total: input.unitReport.numTotalTests ?? 0,
          success: Boolean(input.unitReport.success)
        }
      : null,
    emulatorTestsSummary: input.emulatorReport
      ? {
          passed: input.emulatorReport.numPassedTests ?? 0,
          failed: input.emulatorReport.numFailedTests ?? 0,
          total: input.emulatorReport.numTotalTests ?? 0,
          success: Boolean(input.emulatorReport.success)
        }
      : null,
    failureReasons
  };
}

export function formatDeploymentReleaseMarkdown(report) {
  const lines = [
    `# Deployment & Release Report — DistributionFlow-ERP & RetailFlow v${report.version}`,
    '',
    `- **Overall Deployment Verdict:** **${report.overallDeploymentStatus}**`,
    `- **Commit SHA:** \`${report.commitSha}\``,
    `- **Backup Branch Created Before Extract:** \`${report.backup?.backupBranch || 'None'}\``,
    `- **Generated At (UTC):** ${report.generatedAtIso}`,
    '',
    '## Pipeline Stage Outcomes',
    '',
    '| Stage | Outcome |',
    '| :--- | :---: |',
    ...Object.entries(report.stages).map(([k, v]) => `| \`${k}\` | **${v}** |`),
    ''
  ];

  if (report.failureReasons.length > 0) {
    lines.push('## Blocking Reasons (Deployment NOT Certified Successful)', '');
    for (const r of report.failureReasons) {
      lines.push(`- ${r}`);
    }
    lines.push('');
  } else {
    lines.push(
      '## Certified Production Websites',
      '',
      '- `https://distributionflow-erp.pages.dev` — Deployed & Independently Verified (**PASS**)',
      '- `https://retailflow-erp.pages.dev` — Deployed & Independently Verified (**PASS**)',
      ''
    );
  }

  lines.push(
    '## Fast Rollback Instructions (Lenovo Tab P12 — Zero Terminal Commands)',
    '',
    '1. **15-Second Site Rollback (Cloudflare Pages):** Open Cloudflare Dashboard -> Workers & Pages -> choose `distributionflow-erp` or `retailflow-erp` -> Deployments -> tap `⋮` on the previous green deployment -> **Rollback to this deployment**.',
    `2. **Full Repository Rollback (GitHub):** This run's pre-extract backup branch is \`${report.backup?.backupBranch || 'backup/pre-...'}\` (or re-upload your saved local backup ZIP via GitHub -> Add file -> Upload files -> Commit changes).`
  );

  return lines.join('\n') + '\n';
}

function runCli() {
  const pkg = readJsonIfExists('package.json') ?? { version: 'unknown' };
  const backupMeta = readJsonIfExists('backup-metadata.json');
  const liveVerification = readJsonIfExists('live-deployment-verification.json');
  const unitReport = readJsonIfExists('test-report.json');
  const emulatorReport = readJsonIfExists('emulator-test-report.json');

  const report = buildDeploymentReleaseReport({
    version: pkg.version,
    commitSha: process.env.GITHUB_SHA || 'local',
    backupMeta,
    liveVerification,
    unitReport,
    emulatorReport,
    outcomes: {
      backupAndExtract: process.env.OUTCOME_BACKUP,
      reproducibleInstall: process.env.OUTCOME_INSTALL,
      npmAudit: process.env.OUTCOME_AUDIT,
      typecheck: process.env.OUTCOME_TYPECHECK,
      unitTests: process.env.OUTCOME_UNIT,
      firestoreEmulator: process.env.OUTCOME_EMULATOR,
      retailflowOfflineE2e: process.env.OUTCOME_OFFLINE_E2E,
      productionBuilds: process.env.OUTCOME_BUILDS,
      b2bCloudWriteAudit: process.env.OUTCOME_B2B_AUDIT,
      perfBenchmark: process.env.OUTCOME_PERF,
      deployFirestoreRules: process.env.OUTCOME_DEPLOY_RULES,
      deployDistributionFlow: process.env.OUTCOME_DEPLOY_DF,
      deployRetailFlow: process.env.OUTCOME_DEPLOY_RF,
      verifyBothLiveSites: process.env.OUTCOME_VERIFY_LIVE
    }
  });

  writeFileSync('deployment-release-report.json', JSON.stringify(report, null, 2) + '\n', 'utf-8');
  const md = formatDeploymentReleaseMarkdown(report);
  writeFileSync('deployment-release-report.md', md, 'utf-8');
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n' + md, 'utf-8');
  }
  console.log(`Generated deployment-release-report.md (${report.overallDeploymentStatus})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
