import { useState } from 'react';
import { useCamera, useLink, useStation, useStore } from '../app/useStation';
import type { Roi } from '../core/vision/image';
import { ProcessPanel } from '../ui/console/ProcessPanel';
import { RecordsPanel } from '../ui/console/RecordsPanel';
import { ReferencePanel } from '../ui/console/ReferencePanel';
import { SimPanel } from '../ui/console/SimPanel';
import { TopBar } from '../ui/console/TopBar';
import { VerdictPanel } from '../ui/console/VerdictPanel';
import { VideoPanel } from '../ui/console/VideoPanel';
import { CloudPanel } from '../ui/console/CloudPanel';
import { Dialog } from '../ui/console/Dialog';
import '../ui/console/desktop.css';

export default function Console() {
  const st = useStation();
  const cam = useCamera();
  const link = useLink();
  const store = useStore();
  const [refOpen, setRefOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [draftRoi, setDraftRoi] = useState<Roi | null>(null);
  const closeRef = () => { setRefOpen(false); setDraftRoi(null); };
  return (
    <div className={'inspection-console ' + (st.mode === 'sim' ? 'inspection-console--sim' : '')}>
      <TopBar st={st} cam={cam} link={link} store={store} onOpenCloud={() => setCloudOpen(true)} onToggleSim={() => setSimOpen(!simOpen)} simOpen={simOpen} />
      <main className="console-workspace" aria-label="검사 작업 공간">
        <div className="console-camera-column">
          <VideoPanel st={st} cam={cam} refOpen={refOpen} onToggleRef={() => refOpen ? closeRef() : setRefOpen(true)} draftRoi={refOpen ? draftRoi : null} />
        </div>
        <div className="console-insight-column">
          <VerdictPanel st={st} />
          <ProcessPanel st={st} link={link} />
        </div>
      </main>
      <RecordsPanel st={st} />
      <footer className="console-footer">
        <span><b>4″ MODEL WAFER</b> · 인쇄 시편 비교 · 실제 반도체 미세 결함 검사가 아니에요</span>
        <span>운전 시작·정지·복구·수거 확인은 <b>HMI</b>에서 해요.</span>
      </footer>
      {refOpen && <Dialog title="기준 사진 설정" onClose={closeRef} modal={false} className="console-reference-drawer">
        <ReferencePanel st={st} draft={draftRoi} setDraft={setDraftRoi} onClose={closeRef} />
      </Dialog>}
      {st.mode === 'sim' && simOpen && <Dialog title="가상 장치 조작" onClose={() => setSimOpen(false)} modal={false} className="console-sim-drawer">
        <SimPanel st={st} />
      </Dialog>}
      {cloudOpen && <Dialog title="팀 계정" onClose={() => setCloudOpen(false)} className="console-cloud-dialog"><CloudPanel /></Dialog>}
    </div>
  );
}
