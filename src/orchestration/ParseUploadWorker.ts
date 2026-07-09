import { ParseUploadJob } from './ParseUploadJob.js';

type ParseUploadRequestType = Parameters<typeof ParseUploadJob.run>[0];
type ParseUploadResponseType = Awaited<ReturnType<typeof ParseUploadJob.run>>;

type ParseUploadWorkerContextType = {
  addEventListener(type: 'message', handler: (event: { 'data': ParseUploadRequestType }) => void): void;
  postMessage(message: ParseUploadResponseType): void;
};

const workerContext = globalThis as unknown as ParseUploadWorkerContextType;

workerContext.addEventListener('message', (event) => {
  void ParseUploadJob.run(event.data).then((response) => {
    workerContext.postMessage(response);
  });
});
