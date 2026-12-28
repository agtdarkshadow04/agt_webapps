import assert from 'node:assert/strict';
import { it } from 'node:test';
import { isHexColor, luminanceOf, readableColor } from '../lib/colors';

it('a colour that is bright enough stays as it was chosen', () => {
  for (const color of ['#ffb451', '#ff6c68', '#8fd3ff', '#ffffff']) assert.equal(readableColor(color.toUpperCase()), color);
});

it('a dark colour gets lighter until it can be read on a chip, and keeps its hue', () => {
  const surface = luminanceOf('#111111');
  for (const color of ['#000000', '#000080', '#800000', '#ff0000', '#0000ff', '#1a1a1a']) {
    const shade = readableColor(color);
    // The chip's background is at most a tenth of the way from the surface to the shade.
    const behind = luminanceOf(`#${[1, 3, 5].map((start) => Math.round(0x11 * 0.9 + Number.parseInt(shade.slice(start, start + 2), 16) * 0.1).toString(16).padStart(2, '0')).join('')}`);
    assert.ok((luminanceOf(shade) + 0.05) / (behind + 0.05) >= 4.5, `${color} as ${shade}`);
    assert.ok(luminanceOf(shade) > surface);
  }
  const [red, green, blue] = [1, 3, 5].map((start) => Number.parseInt(readableColor('#000080').slice(start, start + 2), 16));
  assert.ok(blue > red && red === green);
});

it('a colour is six hexadecimal digits after a #', () => {
  assert.ok(isHexColor('#FFB451') && isHexColor('#ffb451'));
  for (const value of ['', 'red', '#fff', '#ffb4512', 'ffb451', '#gggggg', '#ffb451;']) assert.equal(isHexColor(value), false, value);
});
