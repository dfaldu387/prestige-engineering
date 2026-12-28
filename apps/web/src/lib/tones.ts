/**
 * Accent palette shared by stat cards, role cards and quick actions. Each tone
 * maps to one set of class strings so colour decisions live in one place.
 */
export type Tone = 'brand' | 'blue' | 'teal' | 'orange' | 'slate' | 'coral' | 'yellow';

export const TONE_CLASSES: Record<Tone, { solid: string; soft: string; text: string; bar: string }> = {
  brand: { solid: 'bg-[#C1151F] text-white', soft: 'bg-[#C1151F]/10', text: 'text-[#C1151F]', bar: 'bg-[#C1151F]' },
  blue: { solid: 'bg-[#1476B5] text-white', soft: 'bg-[#1476B5]/10', text: 'text-[#1476B5]', bar: 'bg-[#1476B5]' },
  teal: { solid: 'bg-[#2F7D6B] text-white', soft: 'bg-[#2F7D6B]/10', text: 'text-[#2F7D6B]', bar: 'bg-[#2F7D6B]' },
  orange: { solid: 'bg-[#B26A14] text-white', soft: 'bg-[#B26A14]/10', text: 'text-[#B26A14]', bar: 'bg-[#B26A14]' },
  slate: { solid: 'bg-[#64748B] text-white', soft: 'bg-[#64748B]/10', text: 'text-[#64748B]', bar: 'bg-[#64748B]' },
  coral: { solid: 'bg-[#8A4B6B] text-white', soft: 'bg-[#8A4B6B]/10', text: 'text-[#8A4B6B]', bar: 'bg-[#8A4B6B]' },
  yellow: { solid: 'bg-[#A68A1F] text-white', soft: 'bg-[#A68A1F]/20', text: 'text-[#8A7219]', bar: 'bg-[#A68A1F]' },
};

/** Hex values for charts, which need raw colours rather than class names. */
export const TONE_HEX: Record<Tone, string> = {
  brand: '#C1151F',
  blue: '#1476B5',
  teal: '#2F7D6B',
  orange: '#B26A14',
  slate: '#64748B',
  coral: '#8A4B6B',
  yellow: '#A68A1F',
};

/** Accent for each system role; custom roles rotate through the palette. */
export const ROLE_TONE: Record<string, Tone> = {
  'super-admin': 'brand',
  admin: 'blue',
  manager: 'teal',
  quality: 'blue',
  production: 'orange',
  office: 'yellow',
  hr: 'coral',
  viewer: 'slate',
};

const ROTATION: Tone[] = ['coral', 'yellow', 'blue', 'teal', 'brand', 'slate', 'orange'];

export function roleTone(slug: string, index = 0): Tone {
  return ROLE_TONE[slug] ?? ROTATION[index % ROTATION.length]!;
}
