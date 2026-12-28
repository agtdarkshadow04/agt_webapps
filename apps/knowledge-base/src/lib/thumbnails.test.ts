import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { imagesIn, thumbnailArea } from './thumbnails';

const [ONE, TWO] = ['0b6f3c1e-8a2d-4c7e-9f10-2a3b4c5d6e7f', '1c7f4d2f-9b3e-4d8f-8a21-3b4c5d6e7f80'];

describe('thumbnails', () => {
  it('show the centre of an image in their own shape', () => {
    assert.deepEqual(thumbnailArea(1280, 720), { x: 0, y: 0, width: 1280, height: 720 });
    assert.deepEqual(thumbnailArea(2000, 720), { x: 360, y: 0, width: 1280, height: 720 });
    assert.deepEqual(thumbnailArea(1280, 1000), { x: 0, y: 140, width: 1280, height: 720 });
    assert.deepEqual(thumbnailArea(1, 1), { x: 0, y: 0, width: 1, height: 1 });
  });

  it('can be any uploaded image of the text', () => {
    const text = `![A \\[star\\] map](/uploads/${ONE}.png) ![](</uploads/${TWO}.webp> "t") ![Again](/uploads/${ONE}.png)
      ![Elsewhere](https://example.org/a.png) [A link](/uploads/${TWO}.webp) ![Wrong](/uploads/x.png)`;
    assert.deepEqual(imagesIn(text), [
      { id: ONE, url: `/uploads/${ONE}.png`, alt: 'A [star] map' },
      { id: TWO, url: `/uploads/${TWO}.webp`, alt: '' },
    ]);
  });
});
