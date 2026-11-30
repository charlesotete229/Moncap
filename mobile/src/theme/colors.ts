export interface Palette {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  primaryText: string;
  success: string;
  warning: string;
  danger: string;
}

export const lightPalette: Palette = {
  background: '#F4F6FC',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF2FF',
  text: '#17213B',
  textMuted: '#74809A',
  border: '#E4E9F3',
  primary: '#536DFE',
  primaryText: '#FFFFFF',
  success: '#159B75',
  warning: '#D98A25',
  danger: '#D95368',
};

export const darkPalette: Palette = {
  background: '#101729',
  surface: '#18233A',
  surfaceAlt: '#222F4B',
  text: '#F3F6FF',
  textMuted: '#A0AEC7',
  border: '#2B3955',
  primary: '#8294FF',
  primaryText: '#101729',
  success: '#48C6A0',
  warning: '#F0B35A',
  danger: '#FF8294',
};
