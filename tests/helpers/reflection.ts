// 소프트웨어 회귀 시험용 합성 조명/가림. 실제 카메라 사진이나 성능 측정값이 아니다.
import { makeGray, makeRoiImage, type RoiImage } from '../../src/core/vision/image';

export interface Glow {
  /** ROI 한 변을 1로 한 카메라 좌표 (원점은 ROI 중심) */
  x: number;
  y: number;
  sigmaX: number;
  sigmaY: number;
  /** 센서 휘도에 더하는 빛의 크기. 255에서 잘리면 무늬 정보가 사라진다. */
  amplitude: number;
}

export function withGlow(img: RoiImage, glow: Glow): RoiImage {
  const source = img.levels[0];
  const g = makeGray(source.w, source.h);
  for (let y = 0; y < source.h; y++) {
    for (let x = 0; x < source.w; x++) {
      const u = ((x + 0.5 - img.cx) / img.side - glow.x) / glow.sigmaX;
      const v = ((y + 0.5 - img.cy) / img.side - glow.y) / glow.sigmaY;
      const light = glow.amplitude * Math.exp(-(u * u + v * v) / 2);
      const i = y * source.w + x;
      g.data[i] = Math.min(255, source.data[i] + light);
    }
  }
  return makeRoiImage(g, img.rot);
}

/** 같은 밝기의 덩어리가 칩 무늬를 지운 경우. 조명 보정으로 복구하면 안 된다. */
export function withFlatCover(img: RoiImage, level: number): RoiImage {
  const source = img.levels[0];
  const g = makeGray(source.w, source.h);
  g.data.set(source.data);
  for (let y = 0; y < source.h; y++) {
    for (let x = 0; x < source.w; x++) {
      const u = (x + 0.5 - img.cx) / img.side;
      const v = (y + 0.5 - img.cy) / img.side;
      if (((u + 0.08) / 0.30) ** 2 + ((v - 0.12) / 0.29) ** 2 < 1) g.data[y * source.w + x] = level;
    }
  }
  return makeRoiImage(g, img.rot);
}
