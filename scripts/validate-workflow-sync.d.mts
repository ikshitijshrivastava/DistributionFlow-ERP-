export interface WorkflowValidationResult {
  ok: boolean;
  errors: string[];
}

export interface WorkflowSyncComparisonResult {
  ok: boolean;
  changedFiles: string[];
  unchangedFiles: string[];
  errors: string[];
}

export function validateWorkflowYamlContent(
  fileName: string,
  content: string
): WorkflowValidationResult;

export function compareAndStageWorkflowUpdates(options: {
  stageDir: string;
  targetDir: string;
  apply?: boolean;
}): WorkflowSyncComparisonResult;
