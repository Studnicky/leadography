import { CampaignCommitPlannerJob } from './CampaignCommitPlannerJob.js';

type CampaignCommitPlannerRequestType = Parameters<typeof CampaignCommitPlannerJob.run>[0];
type CampaignCommitPlannerResponseType = ReturnType<typeof CampaignCommitPlannerJob.run>;

type CampaignCommitPlannerWorkerLikeType = {
  onerror: ((event: unknown) => void) | null;
  onmessage: ((event: { 'data': CampaignCommitPlannerResponseType }) => void) | null;
  postMessage(message: CampaignCommitPlannerRequestType): void;
  terminate(): void;
};

type CampaignCommitPlannerWorkerCtorType = new (
  url: URL,
  options: { 'type': 'module' }
) => CampaignCommitPlannerWorkerLikeType;

function resolveWorkerCtor(): CampaignCommitPlannerWorkerCtorType | null {
  const globalValue = globalThis as unknown as { 'Worker'?: unknown };
  if (typeof globalValue.Worker !== 'function') {
    return null;
  }
  return globalValue.Worker as CampaignCommitPlannerWorkerCtorType;
}

export class ParallelCampaignCommitPlanner {
  static async plan(request: CampaignCommitPlannerRequestType): Promise<CampaignCommitPlannerResponseType> {
    const WorkerCtor = resolveWorkerCtor();
    if (WorkerCtor === null) {
      return CampaignCommitPlannerJob.run(request);
    }
    const { default: workerUrl } = await import('./CampaignCommitPlannerWorker.ts?worker&url');
    return await new Promise<CampaignCommitPlannerResponseType>((resolve, reject) => {
      const worker = new WorkerCtor(
        new URL(workerUrl, import.meta.url),
        { 'type': 'module' }
      );
      worker.onerror = (event) => {
        worker.terminate();
        reject(event);
      };
      worker.onmessage = (event) => {
        worker.terminate();
        resolve(event.data);
      };
      worker.postMessage(request);
    }).catch(() => {
      return CampaignCommitPlannerJob.run(request);
    });
  }
}
