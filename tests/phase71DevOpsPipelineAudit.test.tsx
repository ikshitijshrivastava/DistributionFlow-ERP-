import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PRODUCTION_SITES,
  formatLiveVerificationMarkdown,
  verifyAllProductionSites,
  verifySingleSite
} from '../scripts/verify-live-deployments.mjs';
import {
  buildDeploymentReleaseReport,
  formatDeploymentReleaseMarkdown
} from '../scripts/generate-deployment-report.mjs';
import { validateLockfileAgainstPackageJson } from '../scripts/check-lockfile-reproducibility.mjs';

function makeMockFetch(routes: Record<string, { status: number; body: string }>) {
  return (async (url: string | URL | Request) => {
    const key = String(url);
    const hit = routes[key] ?? { status: 404, body: 'Not Found' };
    return {
      status: hit.status,
      text: async () => hit.body
    } as unknown as Response;
  }) as unknown as typeof fetch;
}

describe('Phase 71: Hardened Dual-Site DevOps Deployment Pipeline, Independent Live Verification & Lockfile Guard', () => {
  const root = process.cwd();

  it('1. Enforces zero failure suppression, strict reproducible npm ci, pre-extract remote backup & dual-site verification in deploy workflow', () => {
    const wf = readFileSync(resolve(root, 'scripts/deploy.workflow.yml'), 'utf-8');

    expect(wf).not.toContain('|| echo "::warning::');
    expect(wf).not.toContain('npm ci --no-audit --no-fund --include=optional || npm install');
    expect(wf).toContain('wrangler@3.99.0 pages deploy dist --project-name=distributionflow-erp');
    expect(wf).toContain('wrangler@3.99.0 pages deploy dist --project-name="$RF_PROJECT"');

    expect(wf).toContain('https://distributionflow-erp.pages.dev');
    expect(wf).toContain('https://retailflow-erp.pages.dev');
    expect(wf).toContain('node scripts/verify-live-deployments.mjs');

    expect(wf).toContain('node scripts/check-lockfile-reproducibility.mjs');
    expect(wf).toContain('npm ci --no-audit --no-fund --include=optional');

    const pushBackupIdx = wf.indexOf('git push origin "$BACKUP_BRANCH"');
    const verifyBackupIdx = wf.indexOf('git ls-remote --exit-code --heads origin "$BACKUP_BRANCH"');
    const unzipIdx = wf.indexOf('unzip -o "$ZIP_FILE"');
    expect(pushBackupIdx).toBeGreaterThan(-1);
    expect(verifyBackupIdx).toBeGreaterThan(pushBackupIdx);
    expect(unzipIdx).toBeGreaterThan(verifyBackupIdx);

    expect(wf).toContain('node scripts/generate-deployment-report.mjs');
    expect(wf).toContain('deployment-release-report.md');
    expect(wf).toContain('deployment-release-report.json');
    expect(wf).toContain('live-deployment-verification.json');
    expect(wf).toContain('backup-metadata.json');

    const qaScript = readFileSync(resolve(root, 'scripts/generate-qa-report.mjs'), 'utf-8');
    expect(qaScript).not.toContain("'# DistributionFlow-ERP v${pkgVersion}");
    expect(qaScript).toContain('Boolean(emuData && emuData.success)');

    const guide = readFileSync(resolve(root, 'DEVOPS_DEPLOYMENT_AND_ROLLBACK_GUIDE.md'), 'utf-8');
    expect(guide).toContain('Lenovo Tab P12');
    expect(guide).toContain('Rollback');
    expect(guide).toContain('retailflow-erp.pages.dev');
  });

  it('2. Independently verifies BOTH distributionflow-erp.pages.dev and retailflow-erp.pages.dev (PASS when both healthy; FAIL if EITHER site fails)', async () => {
    expect(DEFAULT_PRODUCTION_SITES).toHaveLength(2);

    const healthyFetch = makeMockFetch({
      'https://distributionflow-erp.pages.dev/': {
        status: 200,
        body: '<html><body><div id="root"></div><script type="module" src="/assets/index-df123.js"></script></body></html>'
      },
      'https://distributionflow-erp.pages.dev/assets/index-df123.js': {
        status: 200,
        body: 'console.log("distributionflow boot bundle");' + 'x'.repeat(120)
      },
      'https://distributionflow-erp.pages.dev/demo-player.html': { status: 200, body: '<html><video id="demoVideo"></video></html>' },
      'https://distributionflow-erp.pages.dev/manifest.webmanifest': {
        status: 200,
        body: JSON.stringify({ name: 'DistributionFlow-ERP', start_url: '/', icons: [{ src: '/pwa-192x192.png' }] })
      },
      'https://retailflow-erp.pages.dev/': {
        status: 200,
        body: '<html><body><div id="root"></div><script type="module" src="/assets/index-rf456.js"></script></body></html>'
      },
      'https://retailflow-erp.pages.dev/assets/index-rf456.js': {
        status: 200,
        body: 'console.log("retailflow boot bundle");' + 'x'.repeat(120)
      },
      'https://retailflow-erp.pages.dev/demo-player.html': { status: 200, body: '<html><video id="demoVideo"></video></html>' },
      'https://retailflow-erp.pages.dev/manifest.webmanifest': {
        status: 200,
        body: JSON.stringify({ name: 'RetailFlow', start_url: '/', icons: [{ src: '/retailflow-192x192.png' }] })
      },
      'https://retailflow-erp.pages.dev/offline-cashier-manifest.json': {
        status: 200,
        body: JSON.stringify({ assetCount: 18, urls: ['/index.html'] })
      }
    });

    const passReport = await verifyAllProductionSites(DEFAULT_PRODUCTION_SITES, {
      fetchFn: healthyFetch,
      maxAttempts: 1,
      retryDelayMs: 0
    });
    expect(passReport.allPassed).toBe(true);
    expect(passReport.overallStatus).toBe('PASS');
    expect(passReport.sitesPassed).toBe(2);
    expect(formatLiveVerificationMarkdown(passReport)).toContain('retailflow-erp.pages.dev');

    const brokenRfFetch = makeMockFetch({
      'https://distributionflow-erp.pages.dev/': {
        status: 200,
        body: '<html><body><div id="root"></div><script type="module" src="/assets/index-df123.js"></script></body></html>'
      },
      'https://distributionflow-erp.pages.dev/assets/index-df123.js': {
        status: 200,
        body: 'console.log("ok");' + 'x'.repeat(120)
      },
      'https://distributionflow-erp.pages.dev/demo-player.html': { status: 200, body: '<html><video id="demoVideo"></video></html>' },
      'https://distributionflow-erp.pages.dev/manifest.webmanifest': {
        status: 200,
        body: JSON.stringify({ name: 'DistributionFlow-ERP', start_url: '/', icons: [{ src: '/pwa-192x192.png' }] })
      },
      'https://retailflow-erp.pages.dev/': { status: 500, body: 'Internal Error' }
    });

    const failReport = await verifyAllProductionSites(DEFAULT_PRODUCTION_SITES, {
      fetchFn: brokenRfFetch,
      maxAttempts: 1,
      retryDelayMs: 0
    });
    expect(failReport.allPassed).toBe(false);
    expect(failReport.overallStatus).toBe('FAIL');
    expect(failReport.sitesFailed).toBe(1);

    const badManifestRes = await verifySingleSite(DEFAULT_PRODUCTION_SITES[1], {
      fetchFn: makeMockFetch({
        'https://retailflow-erp.pages.dev/': {
          status: 200,
          body: '<html><body><div id="wrong"></div><script type="module" src="/assets/index-rf.js"></script></body></html>'
        },
        'https://retailflow-erp.pages.dev/assets/index-rf.js': { status: 200, body: 'x'.repeat(200) },
        'https://retailflow-erp.pages.dev/demo-player.html': { status: 200, body: '<html><video id="demoVideo"></video></html>' },
      'https://retailflow-erp.pages.dev/manifest.webmanifest': { status: 200, body: 'not-json' },
        'https://retailflow-erp.pages.dev/offline-cashier-manifest.json': { status: 404, body: 'missing' }
      }),
      maxAttempts: 1,
      retryDelayMs: 0
    });
    expect(badManifestRes.ok).toBe(false);
    expect(badManifestRes.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('3. Certifies deployment SUCCESS only when EVERY stage and BOTH live sites pass — never reports incomplete/failed deployment as successful', () => {
    const allOk = buildDeploymentReleaseReport({
      version: '71.0.0-devops-pipeline-hardening',
      commitSha: 'abc1234',
      backupMeta: { backupBranch: 'backup/pre-20261223-130000' },
      liveVerification: { allPassed: true },
      outcomes: {
        backupAndExtract: 'success',
        reproducibleInstall: 'success',
        npmAudit: 'success',
        typecheck: 'success',
        unitTests: 'success',
        firestoreEmulator: 'success',
        retailflowOfflineE2e: 'success',
        productionBuilds: 'success',
        deployDistributionFlow: 'success',
        deployRetailFlow: 'success',
        verifyBothLiveSites: 'success'
      }
    });
    expect(allOk.overallDeploymentStatus).toBe('SUCCESS');
    expect(allOk.allGatesPassed).toBe(true);
    expect(formatDeploymentReleaseMarkdown(allOk)).toContain('backup/pre-20261223-130000');

    const rfFailed = buildDeploymentReleaseReport({
      version: '71.0.0-devops-pipeline-hardening',
      commitSha: 'abc1234',
      liveVerification: { allPassed: true },
      outcomes: {
        backupAndExtract: 'success',
        reproducibleInstall: 'success',
        npmAudit: 'success',
        typecheck: 'success',
        unitTests: 'success',
        firestoreEmulator: 'success',
        retailflowOfflineE2e: 'success',
        productionBuilds: 'success',
        deployDistributionFlow: 'success',
        deployRetailFlow: 'failure',
        verifyBothLiveSites: 'skipped'
      }
    });
    expect(rfFailed.overallDeploymentStatus).toBe('FAILED_OR_INCOMPLETE');
    expect(rfFailed.allGatesPassed).toBe(false);
    expect(rfFailed.failureReasons.length).toBeGreaterThanOrEqual(2);
  });

  it('4. Validates package-lock.json reproducibility against package.json (rejects synthetic/drifted lockfiles)', () => {
    const pkg = { dependencies: { react: '^18.3.1' }, devDependencies: { vite: '^8.4.4' } };
    expect(validateLockfileAgainstPackageJson(pkg, null).ok).toBe(false);
    expect(
      validateLockfileAgainstPackageJson(pkg, {
        lockfileVersion: 3,
        packages: {
          '': { dependencies: { react: '^18.3.1' }, devDependencies: { vite: '^8.4.4' } }
        }
      }).ok
    ).toBe(false);

    expect(
      validateLockfileAgainstPackageJson(pkg, {
        lockfileVersion: 3,
        packages: {
          '': { dependencies: { react: '^18.3.1' }, devDependencies: { vite: '^8.4.4' } },
          'node_modules/react': { version: '18.3.1' }
        }
      }).ok
    ).toBe(true);

    expect(
      validateLockfileAgainstPackageJson(pkg, {
        lockfileVersion: 3,
        packages: {
          '': { dependencies: { react: '^18.2.0' }, devDependencies: { vite: '^8.4.4' } },
          'node_modules/react': { version: '18.2.0' }
        }
      }).ok
    ).toBe(false);
  });
});
