export interface HSL {
  hue: number; // 0-360
  sat: number; // 0-100
  light: number; // 0-100
}

/** A theme's colour, '#rrggbb' or black, as Layer pictures want it */
export const toHSL = (color: string): HSL => {
  const digits = /^#([0-9a-f]{6})$/i.exec(color)?.[1] ?? '000000';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(digits.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  const light = (max + min) / 2;
  let hue = 0;
  if (range > 0) {
    if (max === r) hue = ((g - b) / range + 6) % 6;
    else if (max === g) hue = (b - r) / range + 2;
    else hue = (r - g) / range + 4;
  }
  const round = (value: number) => Math.round(value * 10) / 10;
  return {
    hue: round(hue * 60),
    sat: round(range === 0 ? 0 : (range / (1 - Math.abs(2 * light - 1))) * 100),
    light: round(light * 100)
  };
};
