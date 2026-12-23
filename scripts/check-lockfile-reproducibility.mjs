import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function validateLockfileAgainstPackageJson(pkg, lock) {
  const errors = [];
  if (!lock || typeof lock !== 'object') {
    return { ok: false, errors: ['package-lock.json is missing or invalid JSON.'] };
  }
  if (!Number.isInteger(lock.lockfileVersion) || lock.lockfileVersion < 2) {
    errors.push(`Unsupported lockfileVersion: ${String(lock.lockfileVersion)} (expected >= 2).`);
  }
  const packages = lock.packages;
  if (!packages || typeof packages !== 'object' || !packages['']) {
    errors.push('package-lock.json is missing root packages[""] metadata.');
  } else {
    const rootEntry = packages[''];
    for (const section of ['dependencies', 'devDependencies']) {
      const pkgDeps = pkg?.[section] ?? {};
      const lockDeps = rootEntry?.[section] ?? {};
      for (const [depName, expectedRange] of Object.entries(pkgDeps)) {
        if (lockDeps[depName] !== expectedRange) {
          errors.push(
            `Lockfile mismatch in ${section}.${depName}: package.json has "${expectedRange}", lockfile has "${lockDeps[depName] ?? 'MISSING'}".`
          );
        }
      }
    }
    const resolvedEntries = Object.keys(packages).filter((k) => k.startsWith('node_modules/'));
    if (resolvedEntries.length === 0) {
      errors.push('package-lock.json contains 0 resolved node_modules entries (synthetic/incomplete lockfile).');
    }
  }
  return { ok: errors.length === 0, errors };
}

function runCli() {
  if (!existsSync('package.json')) {
    console.error('ERROR: package.json not found.');
    process.exit(1);
  }
  if (!existsSync('package-lock.json')) {
    console.error('ERROR: package-lock.json is missing — reproducible npm ci requires a committed package-lock.json.');
    process.exit(1);
  }
  const pkg = JSON.parse(readFileSync('package.json', 'utf-8'));
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf-8'));
  const res = validateLockfileAgainstPackageJson(pkg, lock);
  if (!res.ok) {
    console.error('ERROR: package-lock.json failed reproducibility audit:');
    for (const e of res.errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  const resolvedCount = Object.keys(lock.packages ?? {}).filter((k) => k.startsWith('node_modules/')).length;
  console.log(`PASS: package-lock.json verified (lockfileVersion=${lock.lockfileVersion}, ${resolvedCount} locked packages match package.json).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
