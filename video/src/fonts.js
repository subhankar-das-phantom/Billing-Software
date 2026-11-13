import { loadFont as loadPlusJakartaSans } from '@remotion/google-fonts/PlusJakartaSans';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { loadFont as loadJetBrainsMono } from '@remotion/google-fonts/JetBrainsMono';

const pjs = loadPlusJakartaSans('normal', {
  weights: ['600', '700', '800'],
  subsets: ['latin'],
  ignoreTooManyRequestsWarning: true,
});

const int = loadInter('normal', {
  weights: ['400', '500', '600', '700'],
  subsets: ['latin'],
  ignoreTooManyRequestsWarning: true,
});

const jbm = loadJetBrainsMono('normal', {
  weights: ['500', '700'],
  subsets: ['latin'],
  ignoreTooManyRequestsWarning: true,
});

export const FONT_HEADING = `${pjs.fontFamily}, 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`;
export const FONT_BODY = `${int.fontFamily}, 'Inter', system-ui, -apple-system, sans-serif`;
export const FONT_MONO = `${jbm.fontFamily}, 'JetBrains Mono', monospace`;
