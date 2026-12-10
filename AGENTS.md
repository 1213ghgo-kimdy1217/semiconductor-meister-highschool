# AGENTS.md

최신 반사/조명 변경은 `codex/reflection-aware-inspection`이다. 검사기 `cmp1.1`의 제한된 블록 밝기 보정과 반사 후보 표시는 TEST_RESULTS 11장·HANDOFF 7장을 따른다. 강한 반사/가림을 정상으로 바꾸거나 근거 픽셀을 버리지 않는다. `npm test`는 CPU 경합으로 기존 카메라 시간 제한 시험이 흔들리지 않도록 파일별 직렬 실행하며 assertion/시간 제한은 유지한다. 브라우저 검증에 `tests/e2e/reflection-flow.cjs`도 포함한다.

최신 검증: 코드 `c24079c74060248f0d9f87458ca9f905465b1735`, CI 48504927428 성공(112 단위·194 브라우저). PR #4는 PR #3 위에 쌓았다. 최종 운영 배포는 `dpl_CJyF791NrBZ7N61cha6cv6ho5cyo`이며 자세한 확인 범위는 TEST_RESULTS 11-4를 우선한다.

## 프로젝트와 기준

4인치(101.6mm) 인쇄 시편을 카메라로 OK·NG·HOLD 판정하고, 확정 OK/NG만 Uno 규약 V1로 PLC에 넘기는 웹 콘솔이다. 전용 저장소는 `1213ghgo-kimdy1217/semiconductor-meister-highschool`이다. 별도 `semiguard-ai` 서비스는 건드리지 않는다.

사용자가 제공한 `BAZE_Wafer_Inspection_Build_Brief_4inch.md`, 최신 `PROTOCOL.md`, 현재 대화의 결정을 따른다. 지시서 원문과 `.baze-files/`는 공개 저장소에 올리지 않는다. 다음 작업자는 `HANDOFF.md`와 `TEST_RESULTS.md`를 읽고 실제 현재 상태를 확인한다.

## 장치 경계

- 웹은 촬영·판정·OK/NG·CAPTURE_FAILED 전달만 한다. 운전·이동·정지·복구·수거 확인은 PLC/HMI에서 한다.
- HOLD·불확실·장치 실패를 자동 NG·방출·복구·재개로 바꾸지 않는다. 불확실 판정은 보내지 않고 장치의 검사 시간 초과에 맡긴다.
- 통신 생성기는 HELLO·PING·STATUS·RESULT·CAPTURE_FAILED만 지원한다. 사진·점수·버전을 Uno로 보내지 않는다.
- Supabase 행과 Realtime을 장치 명령 통로로 쓰지 않는다. 클라우드 업로드를 판정/결과 전송 경로에서 await하지 않는다.
- 시험 모드는 실제 포트를 열거나 PLC 판정 신호를 보내지 않는다. 실제/시험/검사만 시험 기록을 구분한다.
- 실물 수거 확인을 웹이 알 수 없어 `collectionConfirmed`는 false다. 배출 동작 종료와 혼동하지 않는다.
- 실제 카메라·Uno·PLC·기구 시험과 가상 시험을 구분한다. 미확정 값은 `HARDWARE_VALUES.md`에 빈칸으로 남긴다.

## 구현 구조와 사용자 결정

- `/`: 검사 콘솔, 네 가지 상태 칸, 기준 등록, 기록·CSV, 팀 로그인.
- `/print`: 글자·QR이 없는 101.6mm 정상/불량 인쇄 시편.
- `/team`: 같은 계정의 여러 PC 기록을 모드별 페이지 조회하고 CSV로 내보낸다.
- `core/camera`, `vision`, `protocol`, `transport`, `station`, `store`, `cloud`의 역할을 분리한다.
- IndexedDB `wafer-inspection-4inch` 버전 2의 `kv`·`records`·`events`를 보존하며 `outbox`를 추가했다. 로컬 자료와 대기 항목은 같은 트랜잭션에 저장한다.
- 업로드 항목은 원래 소유 계정에 묶는다. 로그인 전 항목은 현재 계정·항목 수를 보여 주고 명시적 동의를 받은 뒤에만 배정한다. 계정 변경으로 기존 소유자를 바꾸지 않는다.
- 기준 사진/ROI/판정 기준은 PC `device_id`와 실제/가상 카메라별로 보관한다. 다른 PC 기준을 자동 적용하지 않는다.
- 최신 변경은 대기열에서 합친다. 업로드 중 변경된 항목을 옛 응답으로 지우지 않도록 revision을 확인한다. 검사 행을 관련 이벤트보다 먼저 올린다.

## Supabase와 비밀값

전용 프로젝트 ref는 `ebrpuysakbfjjnjwesjh`다. `supabase/migrations/20261114133634_init_team_storage.sql`과 `20261114134435_keep_newer_snapshots.sql`을 적용했다. 세 표·비공개 `inspection-images` 버킷과 지연 업로드 보호가 있다. 모든 공개 표에 RLS를 켜고 본인 행 SELECT·INSERT·UPDATE만 허용한다. 익명 Auth도 차단한다. UPDATE는 USING/WITH CHECK를 함께 둔다. 이벤트는 다른 소유자의 검사 행을 참조할 수 없다. 오래된 탭이 새 검사/설정 행을 덮어쓰게 하지 않는다.

- 팀 이메일/비밀번호 계정은 Supabase 대시보드에서 만든다. 앱에는 가입 화면을 두지 않는다.
- 실제 키·비밀번호를 코드·번들·문서·GitHub·채팅·출력에 넣지 않는다. 앞부분도 출력하지 않는다. 비밀번호를 채팅으로 요구하지 않는다.
- BAZE에서는 `SUPABASE_PUBLISHABLE_KEY`와 선택 `SUPABASE_URL`을 서버 환경 변수로 공급한다. `/api/cloud-config`는 공개용 주소/키만 반환한다.
- BAZE 밖에서는 무시되는 `.env.local`의 `VITE_SUPABASE_URL`/`VITE_SUPABASE_PUBLISHABLE_KEY`를 허용한다. 공개용 키만 넣는다.
- DB 비밀번호는 작업자의 `SUPABASE_DB_PASSWORD` 환경 변수로만 읽는다. 브라우저에 넣지 않는다. 관리자 키를 가져와 우회하지 않는다.
- Vercel에는 Node 24 `api/cloud-config`와 공통 공개 설정 검증, 미등록 API JSON 404, SPA fallback을 구현했다. Vite 미들웨어는 개발/preview용이다. API가 없는 다른 정적 호스팅에는 공개용 빌드 설정 또는 같은 출처의 설정 API가 필요하다.
- 정책 SQL 시험은 rollback한다. Storage의 직접 삭제 방지 장치를 끄지 않는다. SQL 역할 모의 시험과 실제 Auth/REST/Storage HTTP 시험을 구분한다.

## 검증과 전달

`npm test`, `npm run typecheck`, `npm run build`, 개발 서버에서 `tests/e2e/sim-flow.cjs`·`cloud-flow.cjs`를 실행한다. [최종 CI](https://github.com/1213ghgo-kimdy1217/semiconductor-meister-highschool/actions/runs/43604547968)에서 단위 96/96·타입 검사·빌드·번들 비밀값 검사·기존 브라우저 25/25·클라우드 브라우저 28/28이 통과했고 실제 SQL RLS는 68/68 통과했다. CI는 Ubuntu 24.04에서 Playwright를 별도 `/tmp` 폴더에 설치한다. 클라우드 브라우저 응답은 모형이며 실제 Auth/REST/Storage HTTP와 하드웨어 시험은 미실시다. 최신 결과는 `TEST_RESULTS.md`가 기준이다.

`codex/team-cloud-storage`의 초안 PR #2로 전달한다. **main에 직접 푸시하거나 PR을 임의로 병합하지 않는다.** 키·런타임 자료·`node_modules`·`dist`·`.baze-files`를 커밋하지 않는다.

Vercel Production은 `https://wafer-inspection-4inch.vercel.app`에서 READY로 확인했다. 프로젝트 `prj_wkDJIFpPFENmdYfMXRoDg25ToeWy`, 팀 `team_jygW9ZnBaGtmwpvrc8QVwKNq`다. 배포 코드는 `a70ee06ea10fc2e0b80624597add475c3994bf3c`이며 파일 업로드 배포라 GitHub 자동 동기화가 없다. 코드 수정 후 별도 재배포해야 한다. `SUPABASE_URL`만 등록돼 있고 공개용 키는 미등록이다. 실제 운영 HTTP·브라우저 점검은 연결 문제로 미완료이며 READY를 화면 동작 검증으로 보고하지 않는다. BAZE와 배포 주소의 IndexedDB는 서로 별개다.


## PC 한 화면 검사 콘솔 (2026-12-07)

화면 변경은 codex/desktop-inspection-dashboard / PR #3이며 기존 팀 저장 PR #2 위에 쌓는다. main 직접 푸시·임의 병합 금지는 유지한다. Console의 팀 계정은 상단 버튼으로 여는 Dialog 안에 있다. 기준 사진 설정과 시험 모드의 가상 장치 조작은 비모달 창, 판정/공정/집계 상세는 모달 창이다. 설정 창을 열고 닫을 때 카메라나 DeviceLink를 새로 만들지 않는다.

PC 폭 860px 이상·높이 660px 이상에서 main workspace와 최근 기록/집계를 창 높이에 맞춘다. 좁거나 낮은 창에는 문서 스크롤을 허용하여 내용과 조작을 보존한다. 페이지 overflow:hidden으로 정보를 가려 맞추지 않는다. 영상 object-contain과 ROI SVG의 meet를 함께 유지한다. 최근 10개 기록은 3행 페이지로 보여 준다.

검증에 node tests/e2e/desktop-layout.cjs를 추가한다. 단순 scrollHeight 외에도 패널·기록 행·필수 버튼의 위치, 실제 가상 촬영 OK/NG/HOLD와 전달/수거 구분, 설정 창의 Escape·포커스 복귀를 검사한다. 최신 결과는 TEST_RESULTS.md 10장을 따른다.


최신 화면 배포는 0fc812ae42f0c5a525d491a51df2e71c7c53afef, Production dpl_8RbjMX25Nu9dxmmFpW5QhMN2Tyhv다. 기존 운영 주소에 반영됐고 HTTP 정적 자산/API smoke 확인을 마쳤다. 운영 브라우저 직접 검토는 미실시이며 CI의 가상 장치 화면 검토와 구분한다. 공개 설정 API는 현재 configured:false다. 실제 팀 로그인·REST/Storage와 실물 장치 시험은 별도로 남는다.


최신 PC 대응은 폭 860px부터이며 899×867·1024×768 추가 검증을 포함한다. 최신 검증 커밋 be0bbc38c5cf0569c5c415fd185e3ae1d7b6f795 / CI 47814267072에서 단위96/96·브라우저182/182·타입·빌드·번들 검사가 통과했다. 배포 최신값은 TEST_RESULTS 10-2를 확인한다.

좁은 PC 창 대응을 포함한 최종 배포는 dpl_CQR3w9sYEazdE9K3EibXbLL3VHyi이며 기존 운영 별칭에 연결됐다. 코드 be0bbc38c5cf0569c5c415fd185e3ae1d7b6f795가 기준이다. 앞선 배포 ID보다 TEST_RESULTS 10-2의 최종 정보를 우선한다.
