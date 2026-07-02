export type CvdThresholdInterfaceType = {
  /**
   * Maximum allowed |WCAG-21 contrast drop| between trichromat and
   * CVD-simulated perception. A pair exceeding this magnitude raises a
   * warning. Achromatopsia uses 0 because the BT.709 projection
   * preserves luminance exactly, so the drop signal is meaningless for
   * that type; the `minSimulatedContrast` signal carries the weight.
   */
  'dropMagnitude':        number;
  /**
   * Minimum WCAG-21 luminance contrast the CVD-simulated pair must
   * still meet. [WCAG21] SC 1.4.11 cites 3:1 as the non-text legibility
   * floor; a CVD-simulated pair dropping below this has lost the
   * affordance regardless of how close it stayed to trichromat
   * perception.
   */
  'minSimulatedContrast': number;
};
