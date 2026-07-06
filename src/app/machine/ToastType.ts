/**
 * ToastType — a transient in-app notification rendered as a toast popup.
 *
 * @module
 */

/** A transient in-app notification rendered as a toast popup. */
export type ToastType = {
  'id': number;
  'message': string;
  'severity': 'critical' | 'high' | 'info';
  'target'?: {
    'pocketId': string;
    'tab': 'anomalies' | 'pockets';
  };
};
