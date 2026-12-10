import { describe, expect, it } from 'vitest';
import { analyzeFrame, DEFAULT_THRESHOLDS } from '../src/core/vision/analyze';
import { DEFAULT_ROI } from '../src/core/vision/image';
import { buildStored, GLARE_LEVEL, prepareRefs } from '../src/core/vision/reference';
import { jitter, shoot } from './helpers/scene';
import { withFlatCover, withGlow, type Glow } from './helpers/reflection';

const th = DEFAULT_THRESHOLDS;
const range = { maxShift: th.maxShift, maxRot: th.maxRot };

function register(specimen: 'normal-a' | 'defect-a', seed: number) {
  const shot = jitter(seed, specimen, { gain: 0.65, offset: 0, gradient: 0 });
  const frames = [0, 1, 2, 3].map((i) => shoot({ ...shot, seed: seed * 100 + i }));
  return buildStored(specimen === 'normal-a' ? 'ok' : 'ng', frames, DEFAULT_ROI, [], null);
}

const refs = prepareRefs({ ok: register('normal-a', 120), ng: register('defect-a', 121) }, th.flatten, range);
const edges: Glow[] = [
  { x: 0.43, y: 0.05, sigmaX: 0.24, sigmaY: 0.5, amplitude: 80 },
  { x: 0.02, y: 0.43, sigmaX: 0.5, sigmaY: 0.24, amplitude: 80 },
];

// 기준 등록 영상과 서로 다른 난수/위치/회전으로 새로 만든 합성 촬영이다.
// 실제 인쇄 시편 또는 실제 카메라에서 같은 성능을 보장하는 시험이 아니다.
function fresh(seed: number, specimen: 'normal-a' | 'defect-a' | 'defect-b') {
  return shoot(jitter(seed, specimen, { gain: 0.45, offset: 0, gradient: 0 }));
}

describe('반사와 조명 변화 회귀 (합성 영상)', () => {
  it('반사를 더하지 않은 새 저노출 촬영은 정상·불량을 구분한다', () => {
    for (const [specimen, expected] of [['normal-a', 'OK'], ['defect-a', 'NG']] as const) {
      for (let seed = 140; seed < 144; seed++) {
        const v = analyzeFrame(fresh(seed, specimen), refs, th).v;
        expect(v.verdict, `${specimen}/${seed}: ${JSON.stringify(v)}`).toBe(expected);
      }
    }
  });

  for (const [specimen, expected] of [['normal-a', 'OK'], ['defect-a', 'NG']] as const) {
    it(`${specimen}: 무늬가 남아 있는 곡선 가장자리 조명은 ${expected}를 유지한다`, () => {
      for (let seed = 140; seed < 144; seed++) {
        for (const edge of edges) {
          const img = withGlow(fresh(seed, specimen), edge);
          // 회복 가능한 조명과 정보가 지워진 포화를 구분하는 fixture 자체의 전제.
          expect(Math.max(...img.levels[0].data)).toBeLessThan(GLARE_LEVEL);
          const v = analyzeFrame(img, refs, th).v;
          expect(v.verdict, `${specimen}/${seed}/${edge.x}: ${JSON.stringify(v)}`).toBe(expected);
        }
      }
    });
  }

  it('밝기가 255에서 잘려 무늬가 사라진 반사는 HOLD(반사)다', () => {
    for (const specimen of ['normal-a', 'defect-a'] as const) {
      const img = withGlow(fresh(150, specimen), { x: 0.15, y: 0.1, sigmaX: 0.28, sigmaY: 0.3, amplitude: 400 });
      const v = analyzeFrame(img, refs, th).v;
      expect(v.verdict).toBe('HOLD');
      expect(v.reason).toBe('glare');
    }
  });

  it('작은 포화 반사가 주변 비교 블록까지 가리면 사유를 반사로 안내한다', () => {
    for (const specimen of ['normal-a', 'defect-a'] as const) {
      const img = withGlow(fresh(180, specimen), { x: 0.27, y: 0.08, sigmaX: 0.05, sigmaY: 0.06, amplitude: 400 });
      const v = analyzeFrame(img, refs, th).v;
      expect(v.scores.glare, JSON.stringify(v)).toBeGreaterThan(0.005);
      expect(v.scores.glare, JSON.stringify(v)).toBeLessThan(th.maxGlare);
      expect(v.verdict, JSON.stringify(v)).toBe('HOLD');
      expect(v.reason, JSON.stringify(v)).toBe('glare');
    }
  });

  it('등록하지 않은 불량 B는 가장자리 빛이 더해져도 OK가 되지 않는다', () => {
    for (let seed = 160; seed < 164; seed++) {
      for (const edge of edges) {
        const v = analyzeFrame(withGlow(fresh(seed, 'defect-b'), edge), refs, th).v;
        expect(v.verdict, JSON.stringify(v)).not.toBe('OK');
      }
    }
  });

  it('평평한 밝은 가림이 정상·불량 구별 무늬를 지우면 보정해 판정하지 않는다', () => {
    for (const specimen of ['normal-a', 'defect-a'] as const) {
      for (const level of [170, 255]) {
        const v = analyzeFrame(withFlatCover(fresh(170, specimen), level), refs, th).v;
        expect(v.verdict, `${specimen}/${level}: ${JSON.stringify(v)}`).toBe('HOLD');
      }
    }
  });
});
