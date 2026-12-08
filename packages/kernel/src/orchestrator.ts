export type WorkflowStatus = 'RUNNING' | 'WAITING' | 'COMPLETED' | 'FAILED';
export interface WorkflowStep {
  id: string;
  run: (state: Record<string, unknown>) => void | Promise<void>;
}
export interface Workflow {
  id: string;
  status: WorkflowStatus;
  stepIndex: number;
  state: Record<string, unknown>;
  error?: string;
}
export interface WorkflowStore {
  load(id: string): Promise<Workflow | null>;
  save(workflow: Workflow): Promise<void>;
}
export class WorldOrchestrator {
  constructor(private readonly store: WorkflowStore) {}
  async start(
    id: string,
    steps: readonly WorkflowStep[],
    state: Record<string, unknown> = {},
  ): Promise<Workflow> {
    const existing = await this.store.load(id);
    if (existing) return this.resume(existing, steps);
    const workflow: Workflow = { id, status: 'RUNNING', stepIndex: 0, state: { ...state } };
    return this.resume(workflow, steps);
  }
  async resume(workflow: Workflow, steps: readonly WorkflowStep[]): Promise<Workflow> {
    if (workflow.status === 'COMPLETED') return workflow;
    try {
      while (workflow.stepIndex < steps.length) {
        await steps[workflow.stepIndex]!.run(workflow.state);
        workflow.stepIndex += 1;
        await this.store.save({ ...workflow, state: { ...workflow.state } });
      }
      workflow.status = 'COMPLETED';
      await this.store.save(workflow);
      return workflow;
    } catch (error) {
      workflow.status = 'FAILED';
      workflow.error = error instanceof Error ? error.message : String(error);
      await this.store.save(workflow);
      return workflow;
    }
  }
}
export class MemoryWorkflowStore implements WorkflowStore {
  private readonly data = new Map<string, Workflow>();
  async load(id: string): Promise<Workflow | null> {
    const value = this.data.get(id);
    return value ? { ...value, state: { ...value.state } } : null;
  }
  async save(workflow: Workflow): Promise<void> {
    this.data.set(workflow.id, { ...workflow, state: { ...workflow.state } });
  }
}
