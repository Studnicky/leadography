import { FinalizeDerivedStateJob } from './FinalizeDerivedStateJob.js';

type FinalizeDerivedStateRequestType = Parameters<typeof FinalizeDerivedStateJob.profile>[0];
type FinalizeDerivedStateResponseType = ReturnType<typeof FinalizeDerivedStateJob.profile>;

type FinalizeDerivedStateWorkerContextType = {
  addEventListener(type: 'message', handler: (event: { 'data': FinalizeDerivedStateRequestType }) => void): void;
  postMessage(message: FinalizeDerivedStateResponseType): void;
};

const workerContext = globalThis as unknown as FinalizeDerivedStateWorkerContextType;

workerContext.addEventListener('message', (event) => {
  workerContext.postMessage(FinalizeDerivedStateJob.profile(event.data));
});
