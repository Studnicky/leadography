/**
 * Kalman — constant-acceleration Kalman filter for per-topic mention-count time series.
 *
 * Principled spike detection via Kalman innovation.
 *
 * ## State model
 *
 * The hidden state vector is x = [level, velocity, acceleration] representing unobserved true
 * topic importance. The constant-acceleration transition matrix Φ encodes Newton's first law of
 * motion — level integrates velocity, velocity integrates acceleration, acceleration is noisy
 * but persistent:
 *
 *   Φ = [ 1  dt  dt²/2 ]
 *       [ 0   1     dt  ]
 *       [ 0   0      1  ]
 *
 * With dt = 1 (one bucket per step):
 *
 *   Φ = [ 1  1  0.5 ]
 *       [ 0  1   1  ]
 *       [ 0  0   1  ]
 *
 * Prediction (time-update):
 *   x_pred = Φ · x
 *   P_pred = Φ · P · Φᵀ + Q
 *
 * Observation equation (scalar measurement):
 *   y = H · x + noise,  H = [1, 0, 0]
 *   (only the level component is directly observed — velocity and acceleration are latent)
 *
 * Update (measurement-update):
 *   innovation  = y − H · x_pred          (predicted residual / spike signal)
 *   S           = H · P_pred · Hᵀ + R     (innovation covariance, scalar)
 *   K           = P_pred · Hᵀ / S         (Kalman gain vector 3×1)
 *   x_filt      = x_pred + K · innovation
 *   P_filt      = (I − K · H) · P_pred
 *
 * Spike detection — standardized residual:
 *   spikeScore  = innovation / sqrt(S)
 *
 * A large |spikeScore| means "observation is far above/below what the filter predicted given
 * all prior data" — principled anomaly detection, not a raw count threshold.
 *
 * ## Complexity
 * O(1) per update (fixed 3×3 matrices; no matrix library required — all ops inlined).
 *
 * ## Determinism
 * No Date.now(), Math.random(), or external I/O. Given identical input series, produces
 * identical output states.
 *
 * ## Reference
 * Shumway & Stoffer, *Time Series Analysis and Its Applications* (5th ed.), Ch. 6.
 */

// ─────────────────────────────────────────────────────────────────────────────
// File-local types (structural shapes; not exported at module level)
// ─────────────────────────────────────────────────────────────────────────────

/** Configuration for the Kalman filter noise parameters. */
type KalmanFilterOptionsType = {
  /**
   * Initial covariance diagonal value (P = initialCovariance · I₃).
   *
   * High value → high initial uncertainty (filter learns quickly from first obs).
   * Default: 100.
   */
  readonly 'initialCovariance'?: number
  /**
   * Process noise scalar q — controls how much the hidden state is allowed to
   * deviate from the constant-acceleration model per step.
   *
   * Higher q → filter adapts faster to changes, less smoothing.
   * Lower  q → filter trusts the model more, more smoothing.
   * Default: 1.0.
   */
  readonly 'q'?: number
  /**
   * Measurement noise scalar r — variance of the scalar observation around the true level.
   *
   * Higher r → filter trusts observations less (more smoothing).
   * Lower  r → filter trusts observations more (faster adaptation).
   * Default: 4.0.
   */
  readonly 'r'?: number
};

/** Result of a single Kalman update step. */
type KalmanStateType = {
  /** Filtered acceleration estimate (rate of change of velocity). */
  readonly 'acceleration': number
  /** One-step-ahead prediction residual: y − predicted_level. */
  readonly 'innovation': number
  /** Filtered level estimate (smoothed mention count). */
  readonly 'level': number
  /**
   * Standardized residual: innovation / sqrt(innovation_covariance).
   * |spikeScore| > 2 indicates a statistically anomalous observation (>2σ
   * from the filter's prediction). This is the principled spike signal.
   */
  readonly 'spikeScore': number
  /** Filtered velocity estimate (rate of change per bucket). */
  readonly 'velocity': number
};

// ─────────────────────────────────────────────────────────────────────────────
// 3×3 matrix helpers (row-major, index [row][col])
// All inlined — no external matrix library required.
// ─────────────────────────────────────────────────────────────────────────────

/** 3×3 matrix as a 9-element tuple (row-major). */
type Mat3Type = readonly [
  number, number, number,
  number, number, number,
  number, number, number
];

function mat3Add(A: Mat3Type, B: Mat3Type): Mat3Type {
  return [
    A[0] + B[0], A[1] + B[1], A[2] + B[2],
    A[3] + B[3], A[4] + B[4], A[5] + B[5],
    A[6] + B[6], A[7] + B[7], A[8] + B[8]
  ];
}

function mat3Mul(A: Mat3Type, B: Mat3Type): Mat3Type {
  return [
    A[0] * B[0] + A[1] * B[3] + A[2] * B[6],
    A[0] * B[1] + A[1] * B[4] + A[2] * B[7],
    A[0] * B[2] + A[1] * B[5] + A[2] * B[8],

    A[3] * B[0] + A[4] * B[3] + A[5] * B[6],
    A[3] * B[1] + A[4] * B[4] + A[5] * B[7],
    A[3] * B[2] + A[4] * B[5] + A[5] * B[8],

    A[6] * B[0] + A[7] * B[3] + A[8] * B[6],
    A[6] * B[1] + A[7] * B[4] + A[8] * B[7],
    A[6] * B[2] + A[7] * B[5] + A[8] * B[8]
  ];
}

/** Multiply 3×3 matrix by 3-vector (column). Returns 3-vector. */
function mat3MulVec(A: Mat3Type, v: readonly [number, number, number]): readonly [number, number, number] {
  return [
    A[0] * v[0] + A[1] * v[1] + A[2] * v[2],
    A[3] * v[0] + A[4] * v[1] + A[5] * v[2],
    A[6] * v[0] + A[7] * v[1] + A[8] * v[2]
  ];
}

function mat3ScalarMul(A: Mat3Type, s: number): Mat3Type {
  return [
    A[0] * s, A[1] * s, A[2] * s,
    A[3] * s, A[4] * s, A[5] * s,
    A[6] * s, A[7] * s, A[8] * s
  ];
}

function mat3Transpose(A: Mat3Type): Mat3Type {
  return [
    A[0], A[3], A[6],
    A[1], A[4], A[7],
    A[2], A[5], A[8]
  ];
}

/** Outer product: col vector (3×1) times row vector (1×3) → 3×3. */
function outerProduct(
  col: readonly [number, number, number],
  row: readonly [number, number, number]
): Mat3Type {
  return [
    col[0] * row[0], col[0] * row[1], col[0] * row[2],
    col[1] * row[0], col[1] * row[1], col[1] * row[2],
    col[2] * row[0], col[2] * row[1], col[2] * row[2]
  ];
}

const IDENTITY_3: Mat3Type = [
  1, 0, 0,
  0, 1, 0,
  0, 0, 1
];

// Transition matrix Φ for constant-acceleration model (dt = 1)
// Φ = [ 1  1  0.5 ]
//     [ 0  1   1  ]
//     [ 0  0   1  ]
const PHI: Mat3Type = [
  1, 1, 0.5,
  0, 1, 1,
  0, 0, 1
];

const PHI_T: Mat3Type = mat3Transpose(PHI);

// Observation row vector H = [1, 0, 0] (only level is observed)
const H: readonly [number, number, number] = [1, 0, 0];

// ─────────────────────────────────────────────────────────────────────────────
// Kalman class
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Per-topic Kalman filter tracking hidden [level, velocity, acceleration] state
 * from a scalar observation series (bucket mention counts).
 *
 * Usage:
 *   const filter = new Kalman({ q: 1, r: 4 });
 *   const state = filter.update(mentionCount);
 *   // state.spikeScore > 2.0 → principled spike detected
 *
 * For batch processing of a known series, prefer `Kalman.overSeries`.
 */
export class Kalman {
  /**
   * Extract the innovation covariance S from the current filter state.
   *
   * S = H · P · Hᵀ + R = P[0][0] + r
   */
  get innovationCovariance(): number {
    return this.P[0] + this.r;
  }

  // Covariance matrix P (3×3, row-major)
  private P: Mat3Type;

  private readonly q: number;
  private readonly r: number;
  private xAcceleration: number;

  // State vector x = [level, velocity, acceleration]
  private xLevel: number;

  private xVelocity: number;

  constructor(opts?: KalmanFilterOptionsType) {
    this.q = opts?.q ?? 1.0;
    this.r = opts?.r ?? 4.0;

    // Initialize state to zero — no prior information
    this.xLevel = 0;
    this.xVelocity = 0;
    this.xAcceleration = 0;

    // Initialize covariance to large diagonal (high uncertainty)
    // P = initialCovariance · I₃ (default 100)
    this.P = mat3ScalarMul(IDENTITY_3, opts?.initialCovariance ?? 100);
  }

  /**
   * Fold a Kalman filter over a complete bucket series.
   * Returns one state per bucket (same length as input).
   *
   * The filter always starts from zero state — identical inputs always produce
   * identical outputs (deterministic, no external state).
   *
   * @param counts - time-ordered bucket mention counts
   * @param opts   - noise configuration (same defaults as constructor)
   */
  static overSeries(counts: readonly number[], opts?: KalmanFilterOptionsType): readonly KalmanStateType[] {
    const filter = new Kalman(opts);
    const states: KalmanStateType[] = [];
    for (const count of counts) {
      states.push(filter.update(count));
    }
    return states;
  }

  /**
   * Process a complete series and return only the maximum absolute spike score.
   *
   * This avoids materializing the full per-step state array when callers only
   * need the strongest anomaly in the series.
   */
  static maxAbsSpikeOverSeries(counts: readonly number[], opts?: KalmanFilterOptionsType): number {
    const filter = new Kalman(opts);
    let maxAbsSpikeScore = 0;
    for (const count of counts) {
      const spikeScore = Math.abs(filter.update(count).spikeScore);
      if (spikeScore > maxAbsSpikeScore) {
        maxAbsSpikeScore = spikeScore;
      }
    }
    return maxAbsSpikeScore;
  }

  /**
   * Process a single observation (bucket mention count).
   *
   * O(1) — all operations are fixed-size 3×3 matrix arithmetic.
   *
   * @param count - observed mention count for this time bucket
   * @returns updated Kalman state including innovation and spike score
   */
  update(count: number): KalmanStateType {
    // ── Predict (time-update) ──────────────────────────────────────────────
    //   x_pred = Φ · x
    const xPred = mat3MulVec(PHI, [this.xLevel, this.xVelocity, this.xAcceleration]);

    //   P_pred = Φ · P · Φᵀ + Q,  Q = q · I₃
    const Q: Mat3Type = mat3ScalarMul(IDENTITY_3, this.q);
    const Ppred: Mat3Type = mat3Add(mat3Mul(mat3Mul(PHI, this.P), PHI_T), Q);

    // ── Innovation ────────────────────────────────────────────────────────
    //   innovation = y − H · x_pred   (H = [1,0,0] → predicted level = x_pred[0])
    const predictedLevel = xPred[0];
    const innovation = count - predictedLevel;

    //   S = H · P_pred · Hᵀ + R  (scalar: H selects row/col 0 of P_pred)
    //   Since H = [1,0,0]: H · P_pred · Hᵀ = P_pred[0][0] = Ppred[0]
    const S = Ppred[0] + this.r;

    // ── Kalman gain ────────────────────────────────────────────────────────
    //   K = P_pred · Hᵀ / S  (3×1 vector: first column of P_pred divided by S)
    //   P_pred · Hᵀ = P_pred · [1,0,0]ᵀ = first column of P_pred
    const kGain: readonly [number, number, number] = [
      Ppred[0] / S,
      Ppred[3] / S,
      Ppred[6] / S
    ];

    // ── Update (measurement-update) ───────────────────────────────────────
    //   x_filt = x_pred + K · innovation
    const xFiltLevel = xPred[0] + kGain[0] * innovation;
    const xFiltVelocity = xPred[1] + kGain[1] * innovation;
    const xFiltAcceleration = xPred[2] + kGain[2] * innovation;

    //   P_filt = (I − K · H) · P_pred
    //   K · H is the outer product of K (3×1) and H (1×3) → 3×3
    const KH: Mat3Type = outerProduct(kGain, H);
    const IminusKH: Mat3Type = mat3Add(IDENTITY_3, mat3ScalarMul(KH, -1));
    const Pfilt: Mat3Type = mat3Mul(IminusKH, Ppred);

    // ── Spike score (standardized residual) ───────────────────────────────
    //   spikeScore = innovation / sqrt(S)
    const spikeScore = innovation / Math.sqrt(S);

    // ── Commit new state ──────────────────────────────────────────────────
    this.xLevel = xFiltLevel;
    this.xVelocity = xFiltVelocity;
    this.xAcceleration = xFiltAcceleration;
    this.P = Pfilt;

    return {
      'acceleration': xFiltAcceleration,
      'innovation': innovation,
      'level': xFiltLevel,
      'spikeScore': spikeScore,
      'velocity': xFiltVelocity
    };
  }
}
