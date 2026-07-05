export namespace RetryBudget {

  export function advance(
    current: number,
    max: number,
    label: string,
    uploadId: string
  ): number {
    const next = current + 1;
    if (next > max) {
      throw new Error(`${label} exceeded ${max} retries for uploadId=${uploadId}`);
    }
    return next;
  }

}
