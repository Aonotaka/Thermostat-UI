import type { Connection } from '../lib/store';
import { ClockIcon, SlidersIcon } from './icons';
import type { SheetTab } from './Sheet';

const LABEL = { connected: 'Connected', connecting: 'Connecting…', offline: 'Offline' };
const DOT = { connected: 'bg-green-500', connecting: 'bg-amber-500', offline: 'bg-red-500' };

interface Props {
  name: string;
  connection: Connection;
  simulated: boolean;
  onOpen: (tab: SheetTab) => void;
}

export function Header({ name, connection, simulated, onOpen }: Props) {
  const iconButton = 'grid size-12 place-items-center rounded-full text-ink active:bg-surface';
  return (
    <header className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <h1 className="truncate text-lg leading-tight font-semibold">{name}</h1>
        <p className="flex items-center gap-2 text-sm text-muted">
          <span className={`size-2.5 shrink-0 rounded-full ${DOT[connection]}`} />
          <span role="status">{LABEL[connection]}</span>
          {simulated && (
            <span className="rounded-full border border-muted px-2 text-xs font-semibold text-ink">
              Demo
            </span>
          )}
        </p>
      </div>
      <nav className="-mr-2 flex shrink-0">
        <button className={iconButton} aria-label="Schedule" onClick={() => onOpen('schedule')}>
          <ClockIcon />
        </button>
        <button className={iconButton} aria-label="Settings" onClick={() => onOpen('settings')}>
          <SlidersIcon />
        </button>
      </nav>
    </header>
  );
}
