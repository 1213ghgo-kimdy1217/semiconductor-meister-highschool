import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FrameDetail } from '../src/core/vision/analyze';
import { evidenceImage } from '../src/ui/evidence';

// The renderer only needs the browser ImageData pixel buffer, not a DOM or camera.
class PixelImageData {
  data: Uint8ClampedArray;
  constructor(public width: number, public height: number) {
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}

const detail = (glare?: Uint8Array): FrameDetail => ({
  n: 2,
  view: Float32Array.from([NaN, 80, 160, 245]),
  diff: Float32Array.from([NaN, 0, 5, 5]),
  disc: Uint8Array.from([0, 0, 1, 1]),
  glare,
});
const pixel = (d: ImageData, i: number) => Array.from(d.data.slice(i * 4, i * 4 + 4));

beforeAll(() => vi.stubGlobal('ImageData', PixelImageData));
afterAll(() => vi.unstubAllGlobals());

describe('판정 근거의 반사 표시', () => {
  it('밝게 번진 반사 후보는 기준 차이·구분점과 겹쳐도 노랑으로 구별한다', () => {
    const out = evidenceImage(detail(Uint8Array.from([0, 0, 0, 1])), 'diff');
    const red = pixel(out, 2);
    const amber = pixel(out, 3);
    expect(red[0]).toBeGreaterThan(red[1] * 2);
    expect(amber[0]).toBeGreaterThan(amber[1]);
    expect(amber[1]).toBeGreaterThan(amber[2] * 3);
    expect(amber[1]).toBeGreaterThan(red[1] * 2);
  });

  it('반사 표시는 회색 원본과 비교 원 바깥을 바꾸지 않는다', () => {
    const base = evidenceImage(detail(), 'view');
    const marked = evidenceImage(detail(Uint8Array.from([1, 0, 0, 1])), 'view');
    expect(marked.data).toEqual(base.data);
    expect(pixel(marked, 3)[0]).toBe(pixel(marked, 3)[1]);
    expect(pixel(marked, 0)).toEqual([15, 21, 26, 255]);
  });

  it('반사 후보가 없던 기존 근거도 정상적으로 그린다', () => {
    const legacy = evidenceImage(detail(), 'diff');
    const emptyMask = evidenceImage(detail(new Uint8Array(4)), 'diff');
    expect(legacy.data).toEqual(emptyMask.data);
    expect(pixel(legacy, 3)[0]).toBeGreaterThan(pixel(legacy, 3)[1] * 2);
  });
});
