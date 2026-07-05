import { PocketRescoreJob } from './PocketRescoreJob.js';

type PocketRescoreRequestType = Parameters<typeof PocketRescoreJob.run>[0];
type PocketRescoreResponseType = ReturnType<typeof PocketRescoreJob.run>;

type PocketRescoreWorkerContextType = {
  addEventListener(type: 'message', handler: (event: { 'data': PocketRescoreRequestType }) => void): void;
  postMessage(message: PocketRescoreResponseType): void;
};

const workerContext = globalThis as unknown as PocketRescoreWorkerContextType;

workerContext.addEventListener('message', (event) => {
  workerContext.postMessage(PocketRescoreJob.run(event.data));
});
