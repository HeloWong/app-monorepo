import type { IStackProps } from '@onekeyhq/components';

export type IYmveinPalmLight = 'idle' | 'scanning' | 'success' | 'error';

export type IYmveinPalmModelProps = {
  // Ring light state of the accessory; mirrors the GK1211 status lamp.
  light?: IYmveinPalmLight;
  // Drag to rotate, pinch / ctrl+wheel to zoom, double click to reset.
  interactive?: boolean;
} & Omit<IStackProps, 'children'>;

export const YMVEIN_PALM_LIGHTS: Record<
  IYmveinPalmLight,
  { tint: [number, number, number]; mode: 0 | 1 | 2 }
> = {
  // mode: 0 steady, 1 breathing, 2 chasing
  idle: { tint: [0.065, 0.46, 1], mode: 1 },
  scanning: { tint: [1, 1, 1], mode: 1 },
  success: { tint: [0.12, 0.86, 0.32], mode: 0 },
  error: { tint: [1, 0.28, 0.22], mode: 2 },
};

export const YMVEIN_PALM_STILL_IMAGE =
  require('@onekeyhq/kit/assets/ymvein/palm-pro.png') as number;

export const YMVEIN_PALM_GUIDE_VIDEO =
  require('@onekeyhq/kit/assets/ymvein/palm-guide.mp4') as number;
