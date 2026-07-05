import { CampaignCommitPlannerJob } from './CampaignCommitPlannerJob.js';

type CampaignCommitPlannerRequestType = Parameters<typeof CampaignCommitPlannerJob.run>[0];
type CampaignCommitPlannerResponseType = ReturnType<typeof CampaignCommitPlannerJob.run>;

type CampaignCommitPlannerWorkerContextType = {
  addEventListener(type: 'message', handler: (event: { 'data': CampaignCommitPlannerRequestType }) => void): void;
  postMessage(message: CampaignCommitPlannerResponseType): void;
};

const workerContext = globalThis as unknown as CampaignCommitPlannerWorkerContextType;

workerContext.addEventListener('message', (event) => {
  workerContext.postMessage(CampaignCommitPlannerJob.run(event.data));
});
