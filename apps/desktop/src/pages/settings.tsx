import type { AppSettings } from '@pokervision/shared';
import { useQuery } from '@tanstack/react-query';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { PageHeader, Panel } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Input, Switch } from '@/components/ui/controls';
import { useAction, useStatus } from '@/hooks/use-app';
import { api } from '@/services/api';
import { plural } from '@/services/format';

export function Settings() {
  const status = useStatus();
  if (!status) return null;
  return (
    <>
      <PageHeader title="Settings" />
      <div className="max-w-3xl space-y-4">
        <Folder settings={status.settings} watchError={status.imports.watchError} />
        <Preferences key={JSON.stringify(status.settings)} settings={status.settings} locked={status.pokerStars !== 'stopped'} />
        <Data dataDir={status.dataDir} locked={status.pokerStars !== 'stopped'} />
        <p className="text-[13px] text-muted-foreground">PokerVision {status.version}. Not affiliated with or endorsed by PokerStars.</p>
      </div>
    </>
  );
}

function Folder({ settings, watchError }: { settings: AppSettings; watchError: string | null }) {
  const dir = settings.handHistoryDir;
  const [typed, setTyped] = useState<string | null>(null);
  const [found, setFound] = useState<string[] | null>(null);
  const check = useQuery({ queryKey: ['imports', 'directory', dir], queryFn: () => api.checkDirectory(dir!), enabled: dir !== null });
  const save = useAction(async (path: string) => {
    const result = await api.checkDirectory(path);
    if (!result.ok) throw new Error(result.reason);
    await api.updateSettings({ handHistoryDir: path });
    setTyped(null);
    setFound(null);
  }, 'Hand history folder saved');
  const browse = useAction(async () => {
    const path = await api.chooseDirectory();
    if (path) save.run(path);
  });
  const detect = useAction(async () => setFound(await api.detectDirectories()));
  const stop = useAction(() => api.updateSettings({ handHistoryDir: null }), 'Monitoring stopped');
  const problem = watchError ?? (check.data && !check.data.ok ? check.data.reason : null);

  return (
    <Panel title="PokerStars hand histories">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); save.run((typed ?? dir ?? '').trim()); }}>
        <Input aria-label="Hand history folder" className="flex-1" value={typed ?? dir ?? ''} placeholder="No folder chosen" onChange={(e) => setTyped(e.target.value)} />
        {typed !== null && typed !== dir && <Button disabled={save.pending || !typed.trim()}>Save folder</Button>}
        <Button type="button" variant="outline" onClick={() => browse.run()}>Browse</Button>
        <Button type="button" variant="outline" disabled={detect.pending} onClick={() => detect.run()}>Find automatically</Button>
      </form>
      {dir && (problem ? (
        <p className="mt-2 flex items-center gap-2 text-negative"><CircleAlert className="size-4" />{problem}</p>
      ) : check.data?.ok && (
        <p className="mt-2 flex items-center gap-2 text-muted-foreground">
          <CircleCheck className="size-4 text-positive" />Monitoring this folder, {plural(check.data.textFiles, 'text file')} found
          <button type="button" className="text-primary hover:underline" onClick={() => stop.run()}>Stop monitoring</button>
        </p>
      ))}
      {found && (found.length === 0 ? (
        <p className="mt-3 text-muted-foreground">No PokerStars folder was found in the usual places. Use Browse to choose it. The location is shown in the PokerStars settings described below.</p>
      ) : (
        <ul className="mt-3 divide-y rounded-md border">
          {found.map((path) => (
            <li key={path} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="truncate" title={path}>{path}</span>
              <Button size="sm" variant="outline" disabled={path === dir} onClick={() => save.run(path)}>{path === dir ? 'In use' : 'Use this folder'}</Button>
            </li>
          ))}
        </ul>
      ))}
      <div className="mt-4 rounded-md bg-muted px-4 py-3">
        <p className="font-medium">Turn on hand histories in PokerStars</p>
        <p className="mt-1 text-muted-foreground">
          In PokerStars, open Settings, then Playing History, then Hand History, and turn on Save My Hand History. The folder is shown on the same page. To get final tournament results more reliably, also turn on saving of tournament summaries and choose a folder above both.
        </p>
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">PokerVision closes itself when PokerStars opens, so start it after you play. It only reads your files. It never changes, moves or deletes them.</p>
    </Panel>
  );
}

function Row({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-3 first:pt-0 last:pb-0">
      <div>
        <div className="font-medium">{title}</div>
        <div className="mt-0.5 text-[13px] text-muted-foreground">{note}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

function Preferences({ settings, locked }: { settings: AppSettings; locked: boolean }) {
  const [gap, setGap] = useState(String(settings.sessionGapMinutes));
  const [names, setNames] = useState(settings.screenNames.join(', '));
  const save = useAction((changes: Partial<AppSettings>) => api.updateSettings(changes), 'Settings saved');
  const corrections = useQuery({ queryKey: ['data', 'corrections'], queryFn: () => api.countCorrections(), enabled: !locked });
  const reset = useAction(() => api.resetCorrections(), 'Sessions regrouped automatically');
  const minutes = Number(gap);
  const validGap = Number.isInteger(minutes) && minutes >= 5 && minutes <= 720;
  const list = names.split(',').map((n) => n.trim()).filter(Boolean);
  return (
    <Panel title="Imports and sessions">
      <div className="divide-y">
        <Row title="Import automatically" note="New files are imported when PokerVision starts, and while it is open.">
          <Switch aria-label="Import automatically" checked={settings.autoImport} onCheckedChange={(autoImport) => save.run({ autoImport })} />
        </Row>
        <Row title="Session break" note={validGap ? 'A new session starts after this many minutes without a hand. Changing it regroups all sessions and keeps your manual edits.' : 'Enter a whole number from 5 to 720.'}>
          {validGap && minutes !== settings.sessionGapMinutes && <Button size="sm" onClick={() => save.run({ sessionGapMinutes: minutes })}>Save</Button>}
          <Input aria-label="Session break in minutes" aria-invalid={!validGap} className="w-20 text-right" inputMode="numeric" value={gap} onChange={(e) => setGap(e.target.value)} />
          <span className="text-muted-foreground">min</span>
        </Row>
        <Row title="Your screen names" note="Separate names with commas. Hands dealt to any other name are skipped. Leave empty to import every hand dealt to the account that saved the file.">
          {list.join() !== settings.screenNames.join() && <Button size="sm" onClick={() => save.run({ screenNames: list })}>Save</Button>}
          <Input aria-label="Your screen names" className="w-56" value={names} onChange={(e) => setNames(e.target.value)} />
        </Row>
        {!!corrections.data && (
          <Row title="Manual session edits" note="Undo every split, merge and moved boundary. Session names are kept where possible.">
            <Button size="sm" variant="outline" disabled={reset.pending} onClick={() => reset.run()}>Undo all edits</Button>
          </Row>
        )}
      </div>
    </Panel>
  );
}

function Data({ dataDir, locked }: { dataDir: string; locked: boolean }) {
  const backup = useAction(() => api.createBackup(), (path) => path && `Backup saved to ${path}`);
  const restore = useAction(() => api.restoreBackup());
  const rescan = useAction(() => api.rescan(), 'All files are queued again');
  return (
    <Panel title="Your data">
      <div className="divide-y">
        <Row title="Back up" note="Saves all hands, sessions and settings to one file. PokerVision also keeps its own backup of each of the last five days it was used.">
          <Button size="sm" variant="outline" disabled={backup.pending} onClick={() => backup.run()}>Save a backup</Button>
        </Row>
        <Row title="Restore" note="Replaces all data with a backup, then restarts.">
          <Button size="sm" variant="outline" disabled={restore.pending || locked} onClick={() => restore.run()}>Restore a backup</Button>
        </Row>
        <Row title="Read all files again" note="Useful after an update. Hands already stored are not duplicated.">
          <Button size="sm" variant="outline" disabled={rescan.pending} onClick={() => rescan.run()}>Read again</Button>
        </Row>
        <Row title="Location" note="Everything stays on this computer.">
          <span className="max-w-80 text-right text-[13px] break-all text-muted-foreground select-text">{dataDir}</span>
        </Row>
      </div>
    </Panel>
  );
}
