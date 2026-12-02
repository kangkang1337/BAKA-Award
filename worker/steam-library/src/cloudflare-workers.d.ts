declare module 'cloudflare:workers' {
  export interface WorkflowStep {
    do<T>(name: string, callback: () => Promise<T>): Promise<T>
  }

  export interface WorkflowEvent<T> {
    payload: T
  }

  export abstract class WorkflowEntrypoint<E, P> {
    protected env: E
    protected ctx: unknown
    abstract run(event: WorkflowEvent<P>, step: WorkflowStep): Promise<unknown>
  }
}
