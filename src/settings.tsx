import { useEffect, useId, useState, type ReactNode } from 'react';
import { SegmentedButtons } from './components.js';
import { FeedbackDialog, type FeedbackConfig } from './feedback.js';
import { createSetting } from './persist.js';
import { Modal } from './sections.js';

/*
 * One Settings panel for a site: the site's own choices (language, game text, spoilers, server) first, then the
 * hub's: motion and sound. Every value is kept per browser under one `hub.*` key shared by all sites, so a reader
 * who turns motion down on one site has it down on all of them.
 */

export type MotionChoice = 'system' | 'reduce' | 'full';

/** Motion: follow the system, or force it off or on. */
export const motionSetting = createSetting<MotionChoice>({
  key: 'hub.motion',
  initial: 'system',
  sanitize: (raw) => (raw === 'reduce' || raw === 'full' ? raw : 'system'),
});

const MOTION_ATTR = 'data-hub-motion';

/** Marks `<html>` so CSS can stop animations: `html[data-hub-motion="reduce"]`. */
export function applyMotion(choice: MotionChoice = motionSetting.get()) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute(MOTION_ATTR);
  else root.setAttribute(MOTION_ATTR, choice);
}

/** Internal ids (unit numbers, stage codes) on tiles and page headers: shown, or hidden for a cleaner page. */
export const idsSetting = createSetting<boolean>({
  key: 'hub.ids',
  initial: true,
  sanitize: (raw) => raw !== false,
});

const IDS_ATTR = 'data-hub-ids';

/** Marks `<html>` so CSS hides every `.hub-id`, tile id and header id: `html[data-hub-ids="hide"]`. */
export function applyIds(show: boolean = idsSetting.get()) {
  if (typeof document === 'undefined') return;
  if (show) document.documentElement.removeAttribute(IDS_ATTR);
  else document.documentElement.setAttribute(IDS_ATTR, 'hide');
}

export type ContrastChoice = 'normal' | 'high';

/** High contrast: brighter secondary text, stronger lines, no background art. */
export const contrastSetting = createSetting<ContrastChoice>({
  key: 'hub.contrast',
  initial: 'normal',
  sanitize: (raw) => (raw === 'high' ? 'high' : 'normal'),
});

const CONTRAST_ATTR = 'data-hub-contrast';

export function applyContrast(choice: ContrastChoice = contrastSetting.get()) {
  if (typeof document === 'undefined') return;
  if (choice === 'high') document.documentElement.setAttribute(CONTRAST_ATTR, 'high');
  else document.documentElement.removeAttribute(CONTRAST_ATTR);
}

/**
 * Inline in `<head>` on prerendered sites: applies motion, ids and contrast before the first paint, so a reader never
 * sees a frame of motion, an id or low contrast they turned off.
 */
export const settingsInitScript = `try{var d=document.documentElement,r=function(k){var v=JSON.parse(localStorage.getItem(k));return v&&v.data!==undefined?v.data:v};var m=r('hub.motion');if(m==='reduce'||m==='full')d.setAttribute('${MOTION_ATTR}',m);if(r('hub.ids')===false)d.setAttribute('${IDS_ATTR}','hide');if(r('hub.contrast')==='high')d.setAttribute('${CONTRAST_ATTR}','high')}catch(e){}`;

/** The same script as `settingsInitScript` (it applies motion, ids and contrast); kept for sites that already use it. */
export const motionInitScript = settingsInitScript;

/** True when motion should be kept to a minimum: the reader's choice, else the system setting. */
export function prefersReducedMotion(choice: MotionChoice = motionSetting.get()): boolean {
  if (choice !== 'system') return choice === 'reduce';
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** For players and viewers: re-renders when the choice changes. */
export function useReducedMotion(): boolean {
  const [choice] = motionSetting.use();
  return prefersReducedMotion(choice);
}

export interface VolumeLevels {
  /** 0 to 1 for each. */
  master: number;
  voice: number;
  music: number;
}

const clamp01 = (n: unknown, fallback: number) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback);

/** Volume for every player on every site. */
export const volumeSetting = createSetting<VolumeLevels>({
  key: 'hub.volume',
  initial: { master: 0.8, voice: 1, music: 0.7 },
  sanitize: (raw) => {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<VolumeLevels>;
    return { master: clamp01(r.master, 0.8), voice: clamp01(r.voice, 1), music: clamp01(r.music, 0.7) };
  },
});

/** The level to give an audio element: master times the kind's own level. */
export function volumeFor(kind: 'voice' | 'music', levels: VolumeLevels = volumeSetting.get()): number {
  return levels.master * levels[kind];
}

export function useVolume(kind: 'voice' | 'music'): number {
  const [levels] = volumeSetting.use();
  return volumeFor(kind, levels);
}

export interface SettingsLabels {
  title: ReactNode;
  close: string;
  motion: ReactNode;
  motionHint: ReactNode;
  motionSystem: string;
  motionReduce: string;
  motionFull: string;
  sound: ReactNode;
  master: string;
  voice: string;
  music: string;
  feedback: ReactNode;
  feedbackHint: ReactNode;
  feedbackButton: ReactNode;
  display: ReactNode;
  ids: ReactNode;
  idsHint: ReactNode;
  contrast: ReactNode;
  contrastHint: ReactNode;
  on: string;
  off: string;
  version: (version: string) => ReactNode;
}

const DEFAULT_LABELS: SettingsLabels = {
  title: 'Settings',
  close: 'Close',
  motion: 'Motion',
  motionHint: 'Turning frames, scene effects and page transitions.',
  motionSystem: 'Like my device',
  motionReduce: 'Reduced',
  motionFull: 'Full',
  sound: 'Sound',
  master: 'Master',
  voice: 'Voice lines',
  music: 'Music',
  feedback: 'Feedback',
  feedbackHint: 'A bug, a missing unit, an idea.',
  feedbackButton: 'Send feedback',
  display: 'Display',
  ids: 'Internal IDs',
  idsHint: 'Unit numbers and codes on tiles and page headers.',
  contrast: 'High contrast',
  contrastHint: 'Brighter secondary text and lines, no background art.',
  on: 'On',
  off: 'Off',
  version: (v) => `Version ${v}`,
};

export interface SettingsSection {
  title: ReactNode;
  children: ReactNode;
}

/** One labelled setting: name and hint on the left, the control on the right; stacks on phones. */
export function SettingRow({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <div className="hub-setting" role="group" aria-labelledby={id}>
      <div className="hub-setting__text">
        <div id={id} className="hub-setting__label">{label}</div>
        {hint && <div className="hub-setting__hint">{hint}</div>}
      </div>
      <div className="hub-setting__control">{children}</div>
    </div>
  );
}

function VolumeSlider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const pct = Math.round(value * 100);
  return (
    <label className="hub-volume">
      <span className="hub-volume__label">{label}</span>
      <input type="range" min={0} max={100} step={5} value={pct} onChange={(e) => onChange(Number(e.target.value) / 100)} />
      <span className="hub-volume__value">{pct}%</span>
    </label>
  );
}

export interface SettingsPanelProps {
  open: boolean;
  onClose: () => void;
  /** The site's own settings, shown first. */
  sections?: readonly SettingsSection[];
  /** Show the volume sliders (sites with voice lines or music). */
  sound?: boolean;
  /** Opens the feedback form; leave out when the site has none. */
  onFeedback?: () => void;
  /** Credits and the site's notes, at the bottom. */
  about?: ReactNode;
  /** Show the Internal IDs switch (sites whose tiles or headers show ids). */
  ids?: boolean;
  /** The site's version or build date, at the foot of the panel and sent with feedback. */
  version?: string;
  labels?: Partial<SettingsLabels>;
}

export function SettingsPanel({ open, onClose, sections = [], sound, onFeedback, about, ids, version, labels }: SettingsPanelProps) {
  const l = { ...DEFAULT_LABELS, ...labels };
  const [motion, setMotion] = motionSetting.use();
  const [volume, setVolume] = volumeSetting.use();
  const [showIds, setShowIds] = idsSetting.use();
  const [contrast, setContrast] = contrastSetting.use();
  useEffect(() => { applyMotion(motion); }, [motion]);
  useEffect(() => { applyIds(showIds); }, [showIds]);
  useEffect(() => { applyContrast(contrast); }, [contrast]);
  const onOff = [{ value: 'on', label: l.on }, { value: 'off', label: l.off }];
  return (
    <Modal open={open} onClose={onClose} title={l.title} closeLabel={l.close} className="hub-settings">
      {sections.map((s, i) => (
        <section key={i} className="hub-settings__section">
          <h3 className="hub-settings__title">{s.title}</h3>
          {s.children}
        </section>
      ))}
      <section className="hub-settings__section">
        <h3 className="hub-settings__title">{l.motion}</h3>
        <SettingRow label={l.motion} hint={l.motionHint}>
          <SegmentedButtons
            label={typeof l.motion === 'string' ? l.motion : undefined}
            options={[
              { value: 'system', label: l.motionSystem },
              { value: 'reduce', label: l.motionReduce },
              { value: 'full', label: l.motionFull },
            ]}
            selected={motion}
            onToggle={(v) => setMotion(v as MotionChoice)}
          />
        </SettingRow>
      </section>
      <section className="hub-settings__section">
        <h3 className="hub-settings__title">{l.display}</h3>
        <SettingRow label={l.contrast} hint={l.contrastHint}>
          <SegmentedButtons label={typeof l.contrast === 'string' ? l.contrast : undefined} options={onOff}
            selected={contrast === 'high' ? 'on' : 'off'} onToggle={(v) => setContrast(v === 'on' ? 'high' : 'normal')} />
        </SettingRow>
        {ids && (
          <SettingRow label={l.ids} hint={l.idsHint}>
            <SegmentedButtons label={typeof l.ids === 'string' ? l.ids : undefined} options={onOff}
              selected={showIds ? 'on' : 'off'} onToggle={(v) => setShowIds(v === 'on')} />
          </SettingRow>
        )}
      </section>
      {sound && (
        <section className="hub-settings__section">
          <h3 className="hub-settings__title">{l.sound}</h3>
          <div className="hub-volumes">
            <VolumeSlider label={l.master} value={volume.master} onChange={(v) => setVolume((p) => ({ ...p, master: v }))} />
            <VolumeSlider label={l.voice} value={volume.voice} onChange={(v) => setVolume((p) => ({ ...p, voice: v }))} />
            <VolumeSlider label={l.music} value={volume.music} onChange={(v) => setVolume((p) => ({ ...p, music: v }))} />
          </div>
        </section>
      )}
      {onFeedback && (
        <section className="hub-settings__section">
          <h3 className="hub-settings__title">{l.feedback}</h3>
          <SettingRow label={l.feedback} hint={l.feedbackHint}>
            <button type="button" className="hub-btn hub-btn--sm" onClick={onFeedback}>{l.feedbackButton}</button>
          </SettingRow>
        </section>
      )}
      {about && <section className="hub-settings__section hub-settings__about">{about}</section>}
      {version && <p className="hub-settings__version">{l.version(version)}</p>}
    </Modal>
  );
}

const GearIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);

/** The bar's gear: opens the Settings panel, and from it the feedback form when `feedback` is given. */
export function SettingsButton({ label = 'Settings', panel, feedback }: {
  label?: string;
  panel: Omit<SettingsPanelProps, 'open' | 'onClose' | 'onFeedback'>;
  feedback?: FeedbackConfig;
}) {
  const [open, setOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  useEffect(() => { applyMotion(); applyIds(); applyContrast(); }, []);
  return (
    <>
      <button type="button" className="hub-settings-btn" aria-label={label} title={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <GearIcon />
      </button>
      <SettingsPanel {...panel} open={open} onClose={() => setOpen(false)}
        onFeedback={feedback ? () => { setOpen(false); setFeedbackOpen(true); } : undefined} />
      {feedback && <FeedbackDialog version={panel.version} {...feedback} open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />}
    </>
  );
}
