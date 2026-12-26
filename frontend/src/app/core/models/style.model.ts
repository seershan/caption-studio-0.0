export type AnimationPreset = 'bold_kinetic' | 'karaoke' | 'cinematic' | 'pop';
export type CaptionPlacement = 'bottom' | 'center' | 'top';

export interface CaptionStyle {
  preset: AnimationPreset;
  fontFamily: string;
  fontSize: number;          // px in preview (scaled on export)
  textColor: string;
  highlightColor: string;
  strokeColor: string;
  strokeWidth: number;       // px
  showBackground: boolean;
  bgColor: string;
  bgOpacity: number;         // 0 to 1
  placement: CaptionPlacement;
  uppercase: boolean;
}

export const PRESET_DEFAULTS: Record<AnimationPreset, CaptionStyle> = {
  bold_kinetic: {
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
    preset: 'karaoke',
    fontFamily: 'Inter, system-ui, sans-serif',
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
    preset: 'pop',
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