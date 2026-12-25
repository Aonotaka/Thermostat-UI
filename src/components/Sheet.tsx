import { useEffect, useRef, type ReactNode } from 'react';
import { Segmented } from './Segmented';

export type SheetTab = 'schedule' | 'settings';

const TABS: { value: SheetTab; label: string }[] = [
  { value: 'schedule', label: 'Schedule' },
  { value: 'settings', label: 'Settings' },
];

interface Props {
  tab: SheetTab | null;
  onTab: (tab: SheetTab) => void;
  onClose: () => void;
  children: ReactNode;
}

/** Bottom drawer. <dialog> gives us focus trapping and Esc / Back to close. */
export function Sheet({ tab, onTab, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = tab !== null;

  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Schedule and settings"
      onClose={onClose}
      onClick={(event) => event.target === ref.current && ref.current?.close()}
      className="sheet fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-3xl bg-ground text-ink"
    >
      <div className="flex flex-col gap-5 px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-end gap-3">
          <div className="flex-1 [&_p]:sr-only">
            <Segmented label="Section" options={TABS} value={tab} onChange={onTab} />
          </div>
          <button
            className="min-h-14 rounded-full px-4 font-semibold active:bg-surface"
            onClick={() => ref.current?.close()}
          >
            Done
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
