export interface DeploymentReleaseReport {
  schema: string;
  version: string;
  commitSha: string;
  generatedAtIso: string;
  overallDeploymentStatus: 'SUCCESS' | 'FAILED_OR_INCOMPLETE';
  allGatesPassed: boolean;
  backup: Record<string, unknown>;
  stages: Record<string, string>;
  liveVerification: Record<string, unknown> | null;
  unitTestsSummary: Record<string, unknown> | null;
  emulatorTestsSummary: Record<string, unknown> | null;
  failureReasons: string[];
}

export function buildDeploymentReleaseReport(input: {
  version?: string;
  commitSha?: string;
  backupMeta?: Record<string, unknown> | null;
  liveVerification?: { allPassed?: boolean } | null;
  unitReport?: Record<string, unknown> | null;
  emulatorReport?: Record<string, unknown> | null;
  outcomes?: Record<string, string | undefined>;
}): DeploymentReleaseReport;

export function formatDeploymentReleaseMarkdown(report: DeploymentReleaseReport): string;
