/**
 * alerts — anomaly detection for scored traffic pockets.
 *
 * Anomalies surface in-app as a toast via the ANOMALIES_DETECTED FSM event — there
 * is no external delivery (no Slack/Discord; RT-1 zero-origin). Import directly:
 *   - `Anomaly`         — schema, type, and validate guard for anomaly records
 *   - `AnomalyDetector` — z-score population detector; pure, no I/O
 *
 * @module
 */
