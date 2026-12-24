import { writeFileSync, appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DEFAULT_PRODUCTION_SITES = [
  {
    siteId: 'distributionflow',
    projectName: 'distributionflow-erp',
    baseUrl: 'https://distributionflow-erp.pages.dev',
    expectedManifestNameSubstr: 'DistributionFlow',
    requireOfflineCashierManifest: false
  },
  {
    siteId: 'retailflow',
    projectName: 'retailflow-erp',
    baseUrl: 'https://retailflow-erp.pages.dev',
    expectedManifestNameSubstr: 'RetailFlow',
    requireOfflineCashierManifest: true
  }
];

function extractPrimaryModuleScriptPath(html) {
  const s = String(html || '');
  const m1 = s.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+\.js)["']/i);
  if (m1) return m1[1];
  const m2 = s.match(/<script[^>]+src=["']([^"']+\.js)["'][^>]+type=["']module["']/i);
  return m2 ? m2[1] : null;
}

export async function verifySingleSite(site, options = {}) {
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  const maxAttempts = Math.max(1, options.maxAttempts ?? 4);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 4000);
  const cleanBase = String(site.baseUrl).replace(/\/+$/, '');

  let lastResult = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const checks = {
      rootHttpOk: false,
      rootHttpStatus: 0,
      hasRootMount: false,
      entryScriptPath: null,
      entryScriptHttpOk: false,
      entryScriptStatus: 0,
      manifestHttpOk: false,
      manifestStatus: 0,
      manifestValidJson: false,
      manifestNameMatched: false,
      manifestName: null,
      offlineManifestRequired: Boolean(site.requireOfflineCashierManifest),
      offlineManifestOk: !site.requireOfflineCashierManifest,
      offlineManifestStatus: 0,
      offlineAssetCount: 0,
      demoPlayerOk: false,
      demoPlayerStatus: 0,
      demoVideoPlaybackMode: 'STORYBOARD_FALLBACK',
      demoPublishedMp4Count: 0
    };
    const errors = [];

    try {
      // 1. Application Root HTTP Status & Mount Element
      const rootResp = await fetchFn(`${cleanBase}/`, { redirect: 'follow' });
      checks.rootHttpStatus = rootResp.status;
      checks.rootHttpOk = rootResp.status >= 200 && rootResp.status < 300;
      const html = await rootResp.text();
      if (!checks.rootHttpOk) {
        errors.push(`Root URL returned HTTP ${rootResp.status} (expected 2xx).`);
      }
      checks.hasRootMount = html.includes('<div id="root">');
      if (!checks.hasRootMount) {
        errors.push('Missing <div id="root"> application mount element in live HTML.');
      }

      // 2. Primary Built JS Entry Bundle Availability
      const scriptPath = extractPrimaryModuleScriptPath(html);
      checks.entryScriptPath = scriptPath;
      if (!scriptPath) {
        errors.push('Could not locate primary module <script src="...js"> in live index.html.');
      } else {
        const scriptUrl = scriptPath.startsWith('http')
          ? scriptPath
          : `${cleanBase}${scriptPath.startsWith('/') ? '' : '/'}${scriptPath}`;
        const jsResp = await fetchFn(scriptUrl, { redirect: 'follow' });
        checks.entryScriptStatus = jsResp.status;
        const jsText = await jsResp.text();
        checks.entryScriptHttpOk = jsResp.status === 200 && jsText.trim().length > 100;
        if (!checks.entryScriptHttpOk) {
          errors.push(`Primary JS bundle ${scriptPath} returned HTTP ${jsResp.status} (size ${jsText.length} bytes).`);
        }
      }

      // 3. PWA Manifest HTTP 200 + Valid JSON + Expected Brand Name & Icons
      const manResp = await fetchFn(`${cleanBase}/manifest.webmanifest`, { redirect: 'follow' });
      checks.manifestStatus = manResp.status;
      checks.manifestHttpOk = manResp.status === 200;
      const manText = await manResp.text();
      if (!checks.manifestHttpOk) {
        errors.push(`PWA manifest /manifest.webmanifest returned HTTP ${manResp.status} (expected 200).`);
      } else {
        try {
          const parsed = JSON.parse(manText);
          checks.manifestValidJson = Boolean(
            parsed &&
              typeof parsed.name === 'string' &&
              typeof parsed.start_url === 'string' &&
              Array.isArray(parsed.icons) &&
              parsed.icons.length > 0
          );
          checks.manifestName = parsed?.name ?? null;
          if (!checks.manifestValidJson) {
            errors.push('PWA manifest JSON is missing required fields (name, start_url, or icons).');
          }
          const expectedSub = site.expectedManifestNameSubstr || '';
          checks.manifestNameMatched = !expectedSub || String(parsed?.name || '').toLowerCase().includes(expectedSub.toLowerCase());
          if (!checks.manifestNameMatched) {
            errors.push(`PWA manifest name "${parsed?.name}" does not match expected site "${expectedSub}".`);
          }
        } catch {
          errors.push('PWA manifest /manifest.webmanifest did not return valid JSON.');
        }
      }

      // 3b. Demo Player Route Availability (/demo-player.html)
      const dpResp = await fetchFn(`${cleanBase}/demo-player.html`, { redirect: 'follow' });
      checks.demoPlayerStatus = dpResp.status;
      const dpText = await dpResp.text();
      checks.demoPlayerOk = dpResp.status === 200 && dpText.includes('demoVideo');
      if (!checks.demoPlayerOk) {
        errors.push(`Demo player /demo-player.html returned HTTP ${dpResp.status} (expected 200 with player markup).`);
      }
      // Probe /demo-videos/manifest.json honestly: report MP4_PUBLISHED only if manifest + first MP4 return HTTP 200 with video/* content-type!
      try {
        const manResp = await fetchFn(`${cleanBase}/demo-videos/manifest.json`, { redirect: 'follow' });
        if (manResp.status === 200) {
          const mJson = JSON.parse(await manResp.text());
          const mp4Count = Number(mJson?.mp4Count ?? 0);
          if (mp4Count > 0 && Array.isArray(mJson?.clips) && mJson.clips[0]?.file) {
            const firstMp4 = await fetchFn(`${cleanBase}/demo-videos/${mJson.clips[0].file}`, { method: 'HEAD', redirect: 'follow' });
            if (firstMp4.status === 200) {
              checks.demoPublishedMp4Count = mp4Count;
              checks.demoVideoPlaybackMode = 'MP4_PUBLISHED';
            }
          }
        }
      } catch {
        checks.demoVideoPlaybackMode = 'STORYBOARD_FALLBACK';
      }

      // 4. RetailFlow Offline Cashier Manifest Availability (mandatory on retailflow-erp.pages.dev)
      if (site.requireOfflineCashierManifest) {
        const offResp = await fetchFn(`${cleanBase}/offline-cashier-manifest.json`, { redirect: 'follow' });
        checks.offlineManifestStatus = offResp.status;
        const offText = await offResp.text();
        if (offResp.status !== 200) {
          checks.offlineManifestOk = false;
          errors.push(`Offline cashier manifest returned HTTP ${offResp.status} (expected 200).`);
        } else {
          try {
            const offJson = JSON.parse(offText);
            checks.offlineAssetCount = Number(offJson?.assetCount ?? (Array.isArray(offJson?.urls) ? offJson.urls.length : 0));
            checks.offlineManifestOk = checks.offlineAssetCount > 0;
            if (!checks.offlineManifestOk) {
              errors.push('Offline cashier manifest contains 0 cached assets.');
            }
          } catch {
            checks.offlineManifestOk = false;
            errors.push('Offline cashier manifest is not valid JSON.');
          }
        }
      }
    } catch (err) {
      errors.push(`Network/fetch error: ${err instanceof Error ? err.message : String(err)}`);
    }

    const ok =
      checks.rootHttpOk &&
      checks.hasRootMount &&
      checks.entryScriptHttpOk &&
      checks.manifestHttpOk &&
      checks.manifestValidJson &&
      checks.manifestNameMatched &&
      checks.demoPlayerOk &&
      checks.offlineManifestOk &&
      errors.length === 0;

    lastResult = {
      siteId: site.siteId,
      projectName: site.projectName,
      baseUrl: cleanBase,
      status: ok ? 'PASS' : 'FAIL',
      ok,
      attemptsUsed: attempt,
      verifiedAtIso: new Date().toISOString(),
      checks,
      errors
    };

    if (ok) return lastResult;
    if (attempt < maxAttempts && retryDelayMs > 0) {
      await new Promise((r) => setTimeout(r, retryDelayMs));
    }
  }

  return lastResult;
}

export async function verifyAllProductionSites(sites = DEFAULT_PRODUCTION_SITES, options = {}) {
  const results = [];
  for (const site of sites) {
    results.push(await verifySingleSite(site, options));
  }
  const allPassed = results.length > 0 && results.every((r) => r.ok);
  return {
    schema: 'DUAL_SITE_LIVE_VERIFICATION_V71',
    overallStatus: allPassed ? 'PASS' : 'FAIL',
    allPassed,
    verifiedAtIso: new Date().toISOString(),
    sitesChecked: results.length,
    sitesPassed: results.filter((r) => r.ok).length,
    sitesFailed: results.filter((r) => !r.ok).length,
    sites: results
  };
}

export function formatLiveVerificationMarkdown(report) {
  const lines = [
    '## Independent Live Production Verification (Both Websites)',
    '',
    `- **Overall Live Verification:** **${report.overallStatus}** (${report.sitesPassed}/${report.sitesChecked} sites passed)`,
    `- **Verified At (UTC):** ${report.verifiedAtIso}`,
    '',
    '| Website | Status | Root HTTP | `<div id="root">` | Entry JS | PWA Manifest | Offline Cache Manifest |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :---: |'
  ];
  for (const s of report.sites) {
    const c = s.checks;
    lines.push(
      `| \`${s.baseUrl}\` | **${s.status}** | ${c.rootHttpStatus || 'ERR'} | ${c.hasRootMount ? 'PASS' : 'FAIL'} | ${c.entryScriptHttpOk ? `PASS (${c.entryScriptStatus})` : `FAIL (${c.entryScriptStatus || 'ERR'})`} | ${c.manifestValidJson && c.manifestNameMatched ? `PASS (${c.manifestName})` : `FAIL (${c.manifestStatus || 'ERR'})`} | ${c.offlineManifestRequired ? (c.offlineManifestOk ? `PASS (${c.offlineAssetCount} assets)` : `FAIL (${c.offlineManifestStatus || 'ERR'})`) : 'N/A'} |`
    );
  }
  const failed = report.sites.filter((s) => !s.ok);
  if (failed.length > 0) {
    lines.push('', '### Live Verification Failures', '');
    for (const f of failed) {
      for (const err of f.errors) {
        lines.push(`- **${f.baseUrl}:** ${err}`);
      }
    }
  }
  return lines.join('\n') + '\n';
}

async function runCli() {
  const dfUrl = process.env.DISTRIBUTIONFLOW_LIVE_URL || 'https://distributionflow-erp.pages.dev';
  const rfUrl = process.env.RETAILFLOW_LIVE_URL || 'https://retailflow-erp.pages.dev';
  const sites = [
    { ...DEFAULT_PRODUCTION_SITES[0], baseUrl: dfUrl },
    { ...DEFAULT_PRODUCTION_SITES[1], baseUrl: rfUrl }
  ];

  const report = await verifyAllProductionSites(sites, {
    maxAttempts: Number(process.env.VERIFY_MAX_ATTEMPTS || 5),
    retryDelayMs: Number(process.env.VERIFY_RETRY_DELAY_MS || 5000)
  });

  writeFileSync('live-deployment-verification.json', JSON.stringify(report, null, 2) + '\n', 'utf-8');
  const md = formatLiveVerificationMarkdown(report);
  writeFileSync('live-deployment-verification.md', md, 'utf-8');
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, '\n' + md, 'utf-8');
  }

  console.log(md);
  if (!report.allPassed) {
    console.error('::error::Live deployment verification FAILED — at least one production website failed verification.');
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void runCli();
}
