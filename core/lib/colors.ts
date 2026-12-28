/** Colours that members choose. */

export const isHexColor = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value);

const channelsOf = (color: string) => [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16));

/** How bright a colour is to the eye, from 0 to 1 (WCAG's relative luminance). */
export function luminanceOf(color: string): number {
  const [red, green, blue] = channelsOf(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Bright enough for text on the dark pages, also on a tenth of itself, as on a chip (WCAG's 4.5:1). */
const READABLE = 0.25;

/** The colour as text on the dark pages: itself, or if it is too dark to read, the nearest lighter shade that isn't. */
export function readableColor(color: string): string {
  const channels = channelsOf(color);
  for (let white = 0; white < 1; white += 0.05) {
    const shade = `#${channels.map((channel) => Math.round(channel + (255 - channel) * white).toString(16).padStart(2, '0')).join('')}`;
    if (luminanceOf(shade) >= READABLE) return shade;
  }
  return '#ffffff';
}
