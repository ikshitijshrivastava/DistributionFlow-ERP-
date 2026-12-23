export interface LockfileValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateLockfileAgainstPackageJson(
  pkg: Record<string, unknown>,
  lock: Record<string, unknown> | null
): LockfileValidationResult;
