import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';
export const ClubTheme = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#eef2f8',
      100: '#dbe3ef',
      200: '#b4c5df',
      300: '#8ba5cb',
      400: '#5579ae',
      500: '#1A3560',
      600: '#173055',
      700: '#132849',
      800: '#10213b',
      900: '#0B1A33',
      950: '#071222',
    },
    colorScheme: {
      light: {
        primary: {
          color: '#1A3560',
          contrastColor: '#ffffff',
          hoverColor: '#0B1A33',
          activeColor: '#0B1A33',
        },
        highlight: { background: '#CDBD9C', color: '#0D1A2E' },
        surface: {
          0: '#ffffff',
          50: '#faf8f4',
          100: '#F6F2EA',
          200: '#e5dfd4',
          300: '#ccc5b8',
          400: '#a6a296',
          500: '#787b83',
          600: '#48526A',
          700: '#33405a',
          800: '#1A3560',
          900: '#0B1A33',
          950: '#0D1A2E',
        },
      },
    },
  },
  components: {
    dialog: { root: { borderRadius: '16px' } },
    button: { root: { borderRadius: '12px' } },
  },
});
