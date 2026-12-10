import type { ReactNode } from 'react';
import { plainLink, type RenderLink } from './page.js';
import { createSetting } from './persist.js';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/** A dialogue line already mapped from the site's data; `text` is rendered by the site (e.g. RichText). */
export type StoryLineView =
  | { kind: 'place'; text: ReactNode }
  | { kind: 'narration'; text: ReactNode }
  | { kind: 'choice'; text: ReactNode }
  | { kind: 'options'; label?: ReactNode; options: { text: ReactNode; lines: StoryLineView[] }[] }
  | { kind: 'say'; text: ReactNode; name?: ReactNode; nameHref?: string; highlight?: boolean; avatar?: ReactNode; action?: ReactNode };

/** A script read as a column of lines: place headers, narration, choices, speaker rows. */
export function StoryLines({ lines, empty = 'No dialogue in this scene.', lang, renderLink = plainLink, optionsLabel = 'Choice', className }: {
  lines: StoryLineView[];
  empty?: ReactNode;
  lang?: string;
  renderLink?: RenderLink;
  optionsLabel?: ReactNode;
  className?: string;
}) {
  if (!lines.length) return <p className="hub-story__empty">{empty}</p>;
  return (
    <div className={cx('hub-story', className)} lang={lang}>
      {lines.map((line, i) => {
        switch (line.kind) {
          case 'place':
            return <p key={i} className="hub-story__place">— {line.text} —</p>;
          case 'narration':
            return <p key={i} className="hub-story__narration">{line.text}</p>;
          case 'choice':
            return <div key={i} className="hub-story__choice">{line.text}</div>;
          case 'options':
            return (
              <div key={i} className="hub-story__options">
                <p className="hub-story__options-label">{line.label ?? optionsLabel}</p>
                {line.options.map((opt, j) => (
                  <div key={j} className="hub-story__option">
                    <div className="hub-story__choice">{opt.text}</div>
                    {opt.lines.length > 0 && (
                      <div className="hub-story__branch">
                        <StoryLines lines={opt.lines} empty={empty} renderLink={renderLink} optionsLabel={optionsLabel} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          default:
            return (
              <div key={i} className="hub-story__say">
                <div className="hub-story__avatar">{line.avatar}</div>
                <div className="hub-story__body">
                  {line.name && (
                    <div className={cx('hub-story__name', line.highlight && 'is-highlight')}>
                      {line.nameHref ? renderLink({ href: line.nameHref, children: line.name }) : line.name}
                    </div>
                  )}
                  <p className="hub-story__text">{line.text}</p>
                </div>
                {line.action}
              </div>
            );
        }
      })}
    </div>
  );
}

export interface VoiceLineItem {
  id: string;
  tag: ReactNode;
  text?: ReactNode;
  /** False greys out the play button (no clip in this dub, still loading…). */
  available?: boolean;
  note?: ReactNode;
}

export interface VoiceLineLabels {
  play: (tag: string) => string;
  stop: string;
}

const VOICE_LABELS: VoiceLineLabels = { play: (tag) => `Play ${tag}`, stop: 'Stop' };

/** Rows of voice lines with play/stop buttons, two columns on wide screens. */
export function VoiceLineList({ items, playing, onPlay, onStop, lang, labels }: {
  items: VoiceLineItem[];
  playing: string | null;
  onPlay: (id: string) => void;
  onStop?: () => void;
  lang?: string;
  labels?: Partial<VoiceLineLabels>;
}) {
  const t = { ...VOICE_LABELS, ...labels };
  return (
    <div className="hub-voice-list">
      {items.map((item) => {
        const active = playing === item.id;
        const tag = typeof item.tag === 'string' ? item.tag : '';
        return (
          <div key={item.id} className={cx('hub-voice', active && 'is-playing')}>
            <button
              type="button"
              className="hub-voice__play"
              aria-label={active ? t.stop : t.play(tag)}
              aria-pressed={active}
              disabled={item.available === false}
              onClick={() => (active && onStop ? onStop() : onPlay(item.id))}
            >
              <span aria-hidden="true">{active && onStop ? '■' : '▶'}</span>
            </button>
            <div className="hub-voice__body">
              <span className="hub-badge hub-voice__tag">{item.tag}</span>
              {item.text && <p className="hub-voice__text" lang={lang}>{item.text}</p>}
              {item.note && <p className="hub-voice__note">{item.note}</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Text size steps for reading a script, as a multiple of the reader's own size. */
export const READING_SIZES = [0.875, 1, 1.125, 1.25, 1.5, 1.75, 2] as const;

/** The reader's chosen text size (one of READING_SIZES), saved for every story, scene and transcript on the site. */
export const readingSizeSetting = createSetting<number>({
  key: 'hub-reading-size',
  initial: 1,
  sanitize: (raw) => (typeof raw === 'number' && (READING_SIZES as readonly number[]).includes(raw) ? raw : 1),
});

/** [size, set]: multiply the reader's font size by `size` (`style={{ fontSize: `${size}em` }}`), so only the text grows. */
export const useReadingSize = (): [number, (size: number) => void] => {
  const [size, set] = readingSizeSetting.use();
  return [size, set];
};

export interface ReadingSizeLabels {
  /** The group's accessible name. */
  group?: string;
  smaller?: string;
  larger?: string;
  /** Title of the middle button, which shows the size and returns it to 100%. */
  reset?: string;
}

/** Smaller / size / larger buttons for the text of a reader, unlike browser zoom leaving the page layout as it is. */
export function ReadingSizeControl({ labels = {}, className }: { labels?: ReadingSizeLabels; className?: string }) {
  const [size, setSize] = useReadingSize();
  const k = READING_SIZES.indexOf(size as (typeof READING_SIZES)[number]);
  const smaller = labels.smaller ?? 'Smaller text';
  const larger = labels.larger ?? 'Larger text';
  const pct = `${Math.round(size * 100)}%`;
  return (
    <div className={cx('hub-reading-size', className)} role="group" aria-label={labels.group ?? 'Text size'}>
      <button type="button" className="hub-btn hub-btn--sm hub-reading-size__smaller" title={smaller} aria-label={smaller}
        disabled={k <= 0} onClick={() => setSize(READING_SIZES[k - 1])}>A</button>
      <button type="button" className="hub-btn hub-btn--sm hub-reading-size__value" title={labels.reset ?? 'Normal text size'}
        aria-label={`${labels.reset ?? 'Normal text size'} (${pct})`} disabled={size === 1} onClick={() => setSize(1)}>{pct}</button>
      <button type="button" className="hub-btn hub-btn--sm hub-reading-size__larger" title={larger} aria-label={larger}
        disabled={k >= READING_SIZES.length - 1} onClick={() => setSize(READING_SIZES[k + 1])}>A</button>
    </div>
  );
}
