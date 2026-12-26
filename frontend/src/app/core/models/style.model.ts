export type AnimationPreset = 'bold_kinetic' | 'karaoke' | 'cinematic' | 'pop';
export type CaptionPlacement = 'bottom' | 'center' | 'top';

export interface Layout {
  width: number;
  height: number;
  fit: number;
  points: [number, number][];
}

export interface CaptionStyle {
  keywords?: string;
  auto?: boolean;
  emoji?: boolean;
  mapping?: string;
  emphasisScale?: number;
  emphasisColor?: string;
  layouts?: Layout[];
  fontId: string | null;
  x: number;
  y: number;
  textOpacity: number;
  strokeOpacity: number;
  shadow: number;
  shadowOpacity: number;
  shadowColor: string;
  spacing: number;
  padding: number;
  radius: number;
  preset: AnimationPreset;
  fontFamily: string;
  fontSize: number; // design units per 480 short-edge units
  textColor: string;
  highlightColor: string;
  strokeColor: string;
  strokeWidth: number; // px
  showBackground: boolean;
  bgColor: string;
  bgOpacity: number; // 0 to 1
  placement: CaptionPlacement;
  uppercase: boolean;
}

const canvasDefaults = {
  fontId: null,
  x: 0.5,
  y: 0.82,
  textOpacity: 1,
  strokeOpacity: 1,
  shadow: 2,
  shadowOpacity: 0.6,
  shadowColor: '#000000',
  spacing: 0,
  padding: 10,
  radius: 16,
};

export const PRESET_DEFAULTS: Record<AnimationPreset, CaptionStyle> = {
  bold_kinetic: {
    ...canvasDefaults,
    preset: 'bold_kinetic',
    fontFamily: 'Impact, Arial Black, sans-serif',
    fontSize: 34,
    textColor: '#FFFFFF',
    highlightColor: '#FACC15',
    strokeColor: '#000000',
    strokeWidth: 3,
    showBackground: false,
    bgColor: '#000000',
    bgOpacity: 0.6,
    placement: 'bottom',
    uppercase: true,
  },
  karaoke: {
    ...canvasDefaults,
    preset: 'karaoke',
    fontFamily: 'Arial, sans-serif',
    fontSize: 30,
    textColor: '#FFFFFF',
    highlightColor: '#22C55E',
    strokeColor: '#000000',
    strokeWidth: 2,
    showBackground: true,
    bgColor: '#000000',
    bgOpacity: 0.65,
    placement: 'bottom',
    uppercase: false,
  },
  cinematic: {
    ...canvasDefaults,
    preset: 'cinematic',
    fontFamily: 'Georgia, serif',
    fontSize: 26,
    textColor: '#F4F4F5',
    highlightColor: '#FFFFFF',
    strokeColor: '#000000',
    strokeWidth: 1,
    showBackground: false,
    bgColor: '#000000',
    bgOpacity: 0.4,
    placement: 'bottom',
    uppercase: false,
  },
  pop: {
    ...canvasDefaults,
    preset: 'pop',
    y: 0.5,
    fontFamily: 'Arial Black, sans-serif',
    fontSize: 34,
    textColor: '#FFFFFF',
    highlightColor: '#38BDF8',
    strokeColor: '#000000',
    strokeWidth: 3,
    showBackground: false,
    bgColor: '#000000',
    bgOpacity: 0.5,
    placement: 'center',
    uppercase: true,
  },
};
