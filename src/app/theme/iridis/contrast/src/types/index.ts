import type { CvdType } from '../../../core/src/index.ts';

export type CvdMatrixInterfaceType = {
  /** Row-major 3×3 matrix applied to linear sRGB [R, G, B] → [R', G', B'] */
  'matrix': [
    number, number, number,
    number, number, number,
    number, number, number
  ];
  'name':   CvdType;
};

export type * from './Augmentation.ts';
