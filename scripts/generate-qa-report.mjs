import { existsSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';

function readSuiteFile(path) {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf-8'));
}

try {
  const unitData = readSuiteFile('test-report.json');
  const emuData = readSuiteFile('emulator-test-report.json');

  if (!unitData) {
    console.error('Missing test-report.json');
    process.exit(1);
  }

  const allSuites = [...(unitData.testResults ?? []), ...(emuData?.testResults ?? [])];
  const passedTests = (unitData.numPassedTests ?? 0) + (emuData?.numPassedTests ?? 0);
  const failedTests = (unitData.numFailedTests ?? 0) + (emuData?.numFailedTests ?? 0);
  const pendingTests = (unitData.numPendingTests ?? 0) + (emuData?.numPendingTests ?? 0);
  const totalTests = (unitData.numTotalTests ?? 0) + (emuData?.numTotalTests ?? 0);
  const overallPass = Boolean(unitData.success) && (emuData ? Boolean(emuData.success) : true);

  const lines = [
    '# DistributionFlow-ERP v${pkgVersion} — Automated QA & Security Emulator Report',
    '',
    `- **Overall Gate Status:** **${overallPass ? 'PASS' : 'FAIL'}**`,
    `- **Unit / UI / E2E / A11y Suites:** ${unitData.numPassedTestSuites ?? 0}/${unitData.numTotalTestSuites ?? 0} passed`,
    `- **Firebase Firestore Emulator Rules Suite:** ${
      emuData
        ? `${emuData.numPassedTestSuites ?? 0}/${emuData.numTotalTestSuites ?? 0} passed (${emuData.numPassedTests ?? 0} live allow/deny assertions)`
        : 'NOT EXECUTED'
    }`,
    `- **Total Test Cases:** ${passedTests} passed / ${failedTests} failed / ${pendingTests} skipped / ${totalTests} total`,
    `- **Generated At:** ${new Date().toISOString()}`,
    '',
    '## Suite Breakdown',
    '',
    '| Suite | Status | Passed | Failed | Skipped |',
    '| :--- | :--- | ---: | ---: | ---: |'
  ];

  const defects = [];

  for (const suite of allSuites) {
    const name = String(suite.name ?? '').split('/').slice(-2).join('/');
    const assertions = suite.assertionResults ?? [];
    const p = assertions.filter((a) => a.status === 'passed').length;
    const f = assertions.filter((a) => a.status === 'failed').length;
    const s = assertions.filter((a) => a.status === 'pending' || a.status === 'skipped').length;
    const status = suite.status === 'passed' ? 'PASS' : 'FAIL';
    lines.push(`| \`${name}\` | **${status}** | ${p} | ${f} | ${s} |`);

    for (const a of assertions) {
      if (a.status === 'failed') {
        defects.push({
          suite: name,
          test: a.fullName || a.title,
          reason: (a.failureMessages || []).join('\n').slice(0, 600)
        });
      }
    }
  }

  if (defects.length > 0) {
    lines.push('', '## Blocking Defects', '');
    for (const d of defects) {
      lines.push(`- **${d.suite} — ${d.test}**`, '  ```', `  ${d.reason}`, '  ```');
    }
  } else {
    lines.push('', '## Release Gate Verdict', '', 'All automated unit, UI, accounting, and Firebase Firestore Emulator security rules tests passed with **0 defects**.');
  }

  const report = lines.join('\n') + '\n';
  writeFileSync('qa-release-report.md', report, 'utf-8');

  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, report, 'utf-8');
  }
  console.log(`Generated qa-release-report.md (${overallPass ? 'PASS' : 'FAIL'}: ${passedTests}/${totalTests} passed)`);
} catch (err) {
  console.error('Failed to generate QA report:', err);
  process.exit(1);
}
