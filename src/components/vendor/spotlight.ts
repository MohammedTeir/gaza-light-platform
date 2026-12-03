/** Typed entry for the vendored react-bits SpotlightCard (the .tsx file is kept verbatim, unchecked). */
import type { ComponentType, CSSProperties, ReactNode } from 'react';
import Raw from './SpotlightCard';

export type SpotlightCardProps = {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  spotlightColor?: string;
  intensity?: number;
  spotlightSize?: number;
  softness?: number;
  shape?: 'circle' | 'beam';
  borderGlow?: number;
  proximity?: number;
  smoothing?: number;
  ambient?: boolean;
  flare?: boolean;
  grain?: number;
  theme?: 'dark' | 'light';
};

export const SpotlightCard = Raw as unknown as ComponentType<SpotlightCardProps>;
