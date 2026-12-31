export const isHexColor = (c?: string | null): c is string => !!c && /^#[0-9a-f]{6}$/i.test(c);

/** How bright a #rrggbb colour looks (WCAG relative luminance): 0 = black, 1 = white. */
export const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
