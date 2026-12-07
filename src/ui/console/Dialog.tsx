import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Dialog({ title, onClose, children, className = '', modal = true }: {
  title: string; onClose: () => void; children: ReactNode; className?: string; modal?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  const opener = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null);
  close.current = onClose;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = opener.current;
    if (modal) dialog.showModal(); else dialog.show();
    return () => {
      dialog.close();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [modal]);
  return createPortal(
    <dialog ref={ref} aria-labelledby={id} aria-modal={modal ? true : undefined}
      className={'console-dialog ' + (modal ? '' : 'console-dialog--drawer ') + className}
      onCancel={(event) => { event.preventDefault(); close.current(); }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close.current(); }
      }}>
      <div className="console-dialog-header">
        <div><span className="console-eyebrow">INSPECTION WORKSPACE</span><h2 id={id}>{title}</h2></div>
        <button type="button" className="dialog-close" aria-label={title + ' 닫기'} onClick={onClose} autoFocus>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden><path d="m6 6 12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <div className="console-dialog-body">{children}</div>
    </dialog>, document.body,
  );
}
