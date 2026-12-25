import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ControlPanel } from './components/ControlPanel';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { SettingsPanel } from './components/SettingsPanel';
import { SchedulePanel } from './components/SchedulePanel';
import { Sheet, type SheetTab } from './components/Sheet';
import { DemoThermostatApi, HttpThermostatApi } from './lib/api';
import { loadSettings, saveSettings, type Settings } from './lib/settings';
import { ThermostatStore } from './lib/store';
import { useTheme } from './lib/useTheme';

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [unplugged, setUnplugged] = useState(false);
  const [tab, setTab] = useState<SheetTab | null>(null);
  const unpluggedRef = useRef(false);
  unpluggedRef.current = unplugged;

  const { demoMode, endpoint } = settings;
  const store = useMemo(
    () =>
      new ThermostatStore(
        demoMode ? new DemoThermostatApi(() => unpluggedRef.current) : new HttpThermostatApi(endpoint),
      ),
    [demoMode, endpoint],
  );
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);

  useTheme(settings.theme);

  useEffect(() => {
    const onVisibility = () => (document.hidden ? store.sleep() : store.wake());
    const onHide = () => store.sleep();
    store.start();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onHide);
      store.stop();
    };
  }, [store]);

  // Load on opening the schedule, and again if the thermostat comes back.
  const { connection } = state;
  useEffect(() => {
    if (tab === 'schedule' && connection === 'connected') void store.loadSchedule();
  }, [store, tab, connection]);

  const updateSettings = useCallback((change: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...current, ...change };
      saveSettings(next);
      return next;
    });
  }, []);

  const closeSheet = useCallback(() => setTab(null), []);
  const ready = connection === 'connected';
  const mode = state.status?.mode ?? 'off';

  return (
    <div
      data-mode={mode}
      className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1.25rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))]"
    >
      <Header
        name={settings.condoName}
        connection={connection}
        simulated={state.status?.simulated ?? demoMode}
        onOpen={setTab}
      />

      <div role="alert" className="contents">
        {connection === 'offline' && (
          <p className="rounded-2xl bg-red-700 px-4 py-3 font-semibold text-white">
            Thermostat offline — check fan coil power or Wi-Fi
          </p>
        )}
        {connection !== 'offline' && state.notice && (
          <p className="flex items-center justify-between gap-3 rounded-2xl bg-ink py-1 pr-1 pl-4 text-ground">
            {state.notice}
            <button className="min-h-11 rounded-xl px-3 font-semibold" onClick={() => store.dismissNotice()}>
              OK
            </button>
          </p>
        )}
      </div>

      <main className="flex flex-1 flex-col justify-between gap-4">
        <Hero status={state.status} unit={settings.unit} stale={!ready} />
        <ControlPanel
          status={state.status}
          unit={settings.unit}
          disabled={!ready}
          onStep={(direction) => store.adjustTarget(direction)}
          onChange={(patch) => store.control(patch)}
        />
      </main>

      <Sheet tab={tab} onTab={setTab} onClose={closeSheet}>
        {tab === 'schedule' && (
          <SchedulePanel
            schedule={state.schedule}
            failed={state.scheduleFailed}
            notice={state.notice}
            connection={connection}
            unit={settings.unit}
            onChange={(id, change) => store.updatePeriod(id, change)}
          />
        )}
        {tab === 'settings' && (
          <SettingsPanel
            settings={settings}
            onChange={updateSettings}
            unplugged={unplugged}
            onUnplugged={setUnplugged}
            lastContact={state.lastContact}
            lastReading={state.status?.lastUpdated ?? null}
          />
        )}
      </Sheet>
    </div>
  );
}
