import type { ReactNode } from 'react';
import { CREATOR, PRODUCT_NAME, SITE_DOMAIN } from '../config';
import { local } from '../region';
import type { Stats } from '../stats/computeStats';
import { duration, hourLabel, num, pct, shortDate, type NameFn } from './format';

export type Theme = 'marigold' | 'ink' | 'pink' | 'teal' | 'paper';

export interface SlideDef {
  id: string;
  theme: Theme;
  render: (n: NameFn) => ReactNode;
}

/* ------------------------------------------------------------------ *
 * Building blocks
 * ------------------------------------------------------------------ */

export function Card({ theme, kicker, children, footer }: { theme: Theme; kicker: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className={`card t-${theme}`}>
      <div className="kicker">
        <span className="kicker-bubble">{kicker}</span>
      </div>
      <div className="card-body">{children}</div>
      <div className="card-foot">
        {footer && <div className="card-note">{footer}</div>}
        <div className="watermark">{SITE_DOMAIN}</div>
      </div>
    </div>
  );
}

/** A number that counts up when the slide plays (see animate.ts). */
const Count = ({ value }: { value: number }) => <span data-count={value}>{num(value)}</span>;

const Big = ({ children, size = 'xl' }: { children: ReactNode; size?: 'xl' | 'l' | 'm' }) => <div className={`big big-${size}`}>{children}</div>;
const Name = ({ children }: { children: ReactNode }) => <div className="hero-name">{children}</div>;
const Line = ({ children }: { children: ReactNode }) => <p className="line">{children}</p>;

/** Chat bubble: `side` picks which corner gets the tail. */
const Bubble = ({ children, side = 'left', tone = 'solid', split }: { children: ReactNode; side?: 'left' | 'right'; tone?: 'solid' | 'soft'; split?: boolean }) => (
  <div className={`bubble bubble-${side} bubble-${tone}${split ? ' bubble-split' : ''}`}>{children}</div>
);

/* ------------------------------------------------------------------ *
 * Slides (Basic tier). Each returns null when there isn't enough data.
 * ------------------------------------------------------------------ */

type Maker = (s: Stats) => SlideDef | null;

const period = (s: Stats) => (s.partialPeriod ? 'in these months' : `in ${s.year}`);
const coverageNote = (s: Stats) => (s.coverageLabel ? `Your export covers ${s.coverageLabel}` : undefined);

const groupYear: Maker = (s) => ({
  id: 'year',
  theme: 'marigold',
  render: () => (
    <Card theme="marigold" kicker={s.partialPeriod ? "The group's story" : `The group's ${s.year}`} footer={coverageNote(s)}>
      <Big><Count value={s.total} /></Big>
      <Line>messages {period(s)}</Line>
      <div className="stack">
        <Bubble>
          <b>{s.activeDays}</b> of {s.periodDays} days active
          {s.activeDays / s.periodDays > 0.85 ? local('. Yeh group kabhi sota nahi.', '. This group never sleeps.') : ''}
        </Bubble>
        <Bubble side="right">
          Busiest day: <b>{shortDate(s.busiestDay.date)}</b>, {num(s.busiestDay.count)} messages. {local('Kya hua tha us din?', 'What happened that day?')} 👀
        </Bubble>
      </div>
    </Card>
  ),
});

const carried: Maker = (s) =>
  s.members.length < 2
    ? null
    : {
        id: 'carried',
        theme: 'ink',
        render: (n) => {
          const top = s.members.slice(0, 6);
          const max = top[0]!.share;
          return (
            <Card theme="ink" kicker="Who carried the chat">
              <Name>{n(top[0]!.name, true)}</Name>
              <Line>
                sent <b>{pct(top[0]!.share)}</b> of all messages. {local('Akele group chala diya.', 'Kept the group alive single-handedly.')}
              </Line>
              <div className="bars">
                {top.map((m, i) => (
                  <div className="bar-row" key={m.name}>
                    <div className="bar-label">{n(m.name)}</div>
                    <div className="bar-track">
                      <div className={`bar ${i === 0 ? 'bar-hot' : ''}`} style={{ width: `${(m.share / max) * 100}%` }} />
                    </div>
                    <div className="bar-val">{pct(m.share)}</div>
                  </div>
                ))}
              </div>
            </Card>
          );
        },
      };

const silent: Maker = (s) =>
  s.silent.length === 0
    ? null
    : {
        id: 'silent',
        theme: 'teal',
        render: (n) => (
          <Card theme="teal" kicker="The silent ones">
            <Big size="m">Seen. Not replied.</Big>
            <div className="stack">
              {s.silent.map((m, i) => (
                <Bubble key={m.name} side={i % 2 ? 'right' : 'left'} split>
                  <span className="bubble-name">{n(m.name, true)}</span>
                  <span className="bubble-meta">
                    {num(m.count)} message{m.count === 1 ? '' : 's'} <span className="ticks">✓✓</span>
                  </span>
                </Bubble>
              ))}
            </div>
            <Line>{local('Padhte sab hain. Likhte bas yeh kabhi kabhi.', 'They read everything. They just never reply.')}</Line>
          </Card>
        ),
      };

// Needs someone who actually says good morning; early photos alone don't make a champion.
const goodMorning: Maker = (s) =>
  !s.gm.champion
    ? null
    : {
        id: 'gm',
        theme: 'marigold',
        render: (n) => (
          <Card theme="marigold" kicker="Good Morning Champion ☀️">
            <Name>{n(s.gm.champion!.name, true)}</Name>
            <Line>
              said good morning <b>{num(s.gm.champion!.count)}</b> times. Alarm clock of the group.
            </Line>
            {s.gm.earlyImages && (
              <div className="stack">
                <Bubble side="right">
                  📸 <b>{num(s.gm.earlyImages.count)}</b> photos before 9 AM by <b>{n(s.gm.earlyImages.name, true)}</b>. {local('Good morning forward energy', 'Rise and shine energy')} 🌸
                </Bubble>
              </div>
            )}
          </Card>
        ),
      };

const nightOwl: Maker = (s) => {
  const max = Math.max(...s.night.hours);
  return {
    id: 'night',
    theme: 'ink',
    render: (n) => (
      <Card theme="ink" kicker="Night owls 🦉">
        {s.night.owl ? (
          <>
            <Name>{n(s.night.owl.name, true)}</Name>
            <Line>
              <b>{num(s.night.owl.count)}</b> messages between 12 and 4 AM. {local('Neend kab aati hai?', 'Do they ever sleep?')}
            </Line>
          </>
        ) : (
          <Big size="m">Early sleepers, all of you.</Big>
        )}
        <div className="hours">
          {s.night.hours.map((c, h) => (
            <div key={h} className={`hour ${h === s.night.busiestHour ? 'hour-hot' : ''}`} style={{ height: `${Math.max(3, (c / max) * 100)}%` }} />
          ))}
        </div>
        <div className="hours-axis">
          <span>12 AM</span>
          <span>6 AM</span>
          <span>12 PM</span>
          <span>6 PM</span>
          <span>11 PM</span>
        </div>
        <Line>
          Peak hour: <b>{hourLabel(s.night.busiestHour)}</b>
        </Line>
      </Card>
    ),
  };
};

const mediaMachine: Maker = (s) => {
  const m = s.media;
  const topSender = m.top;
  if (!topSender) return null;
  const rows = m.typed
    ? ([
        ['📸', 'Photos', m.images],
        ['🎨', 'Stickers', m.stickers],
        ['🎙️', 'Voice notes', m.voice],
        ['🎞️', 'GIFs', m.gifs],
      ] as const).filter(([, , c]) => c)
    : [];
  return {
    id: 'media',
    theme: 'pink',
    render: (n) => (
      <Card theme="pink" kicker="Media machine">
        <Big size="l"><Count value={m.total} /></Big>
        <Line>photos, stickers, videos & more {period(s)}</Line>
        {rows.length > 0 ? (
          <div className="rows">
            {rows.map(([icon, label, c]) => (
              <div className="row" key={label}>
                <span className="row-icon">{icon}</span>
                <span className="row-label">{label}</span>
                <span className="row-name">{n(c!.name, true)}</span>
                <span className="row-val">{num(c!.count)}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="stack">
            <Bubble>
              <b>{n(topSender.name, true)}</b> sent <b>{num(topSender.count)}</b> of them. {local('Gallery khaali kar di.', 'Camera roll: emptied.')}
            </Bubble>
          </div>
        )}
      </Card>
    ),
  };
};

const comedian: Maker = (s) =>
  !s.comedian
    ? null
    : {
        id: 'comedian',
        theme: 'marigold',
        render: (n) => (
          <Card theme="marigold" kicker="Comedian of the group 😂">
            <Name>{n(s.comedian!.name, true)}</Name>
            <Line>
              made the group laugh <b>{num(s.comedian!.count)}</b> times.
            </Line>
            <div className="stack">
              <Bubble>{n(s.comedian!.name, true)}: *says literally anything*</Bubble>
              <Bubble side="right">😂😂😂</Bubble>
            </div>
            {s.comedian!.topFan && (
              <Line>
                Biggest fan: <b>{n(s.comedian!.topFan.name, true)}</b>, laughed {num(s.comedian!.topFan.count)} time{s.comedian!.topFan.count === 1 ? '' : 's'}.
              </Line>
            )}
          </Card>
        ),
      };

const starterReply: Maker = (s) =>
  !s.starter && !s.replyKing
    ? null
    : {
        id: 'starter',
        theme: 'teal',
        render: (n) => (
          <Card theme="teal" kicker="Starter vs reply king">
            {s.starter && (
              <div className="panel">
                <div className="panel-label">Conversation starter</div>
                <Name>{n(s.starter.name, true)}</Name>
                <Line>
                  broke the silence <b>{num(s.starter.count)}</b> times. {local('"Kya scene hai aaj?"', '"So… what\'s the plan?"')}
                </Line>
              </div>
            )}
            {s.replyKing && (
              <div className="panel">
                <div className="panel-label">Reply king</div>
                <Name>{n(s.replyKing.name, true)}</Name>
                <Line>
                  {s.replyKing.medianSec < 60 ? (
                    <>
                      usually replies <b>within a minute</b>.
                    </>
                  ) : (
                    <>
                      replies in <b>{duration(s.replyKing.medianSec)}</b> flat.
                    </>
                  )}{' '}
                  {local('Phone haath se chhoot-ta hi nahi.', 'Never puts the phone down.')}
                </Line>
              </div>
            )}
          </Card>
        ),
      };

const groupWords: Maker = (s) =>
  s.words.length < 3
    ? null
    : {
        id: 'words',
        theme: 'ink',
        render: () => (
          <Card theme="ink" kicker="The group's words">
            <div className="stack">
              {s.words.map((w, i) => (
                <Bubble key={w.word} side={i % 2 ? 'right' : 'left'} split>
                  <span className="word">{w.word}</span>
                  <span className="bubble-meta">×{num(w.count)}</span>
                </Bubble>
              ))}
            </div>
            {s.emoji && (
              <div className="emoji-row">
                <span className="emoji-big">{s.emoji.emoji}</span>
                <span>
                  Emoji of the year
                  <br />
                  <b>×{num(s.emoji.count)}</b>
                </span>
              </div>
            )}
          </Card>
        ),
      };

const deletedBurst: Maker = (s) =>
  !s.deleted && !s.burst
    ? null
    : {
        id: 'deleted',
        theme: 'pink',
        render: (n) => (
          <Card theme="pink" kicker="Deleted & double texts">
            {s.deleted && (
              <div className="panel">
                <div className="panel-label">Delete button expert</div>
                <Name>{n(s.deleted.name, true)}</Name>
                <div className="stack">
                  <Bubble tone="soft">🚫 This message was deleted</Bubble>
                </div>
                <Line>
                  <b>{num(s.deleted.count)}</b> times. {local('Kya chhupa rahe ho?', 'What are you hiding?')} 🤨
                </Line>
              </div>
            )}
            {s.burst && (
              <div className="panel">
                <div className="panel-label">Double texter</div>
                <Name>{n(s.burst.name, true)}</Name>
                <Line>
                  sent <b>{num(s.burst.count)}</b> messages in a row on {shortDate(s.burst.date)}. {local('Koi reply toh karo', 'Someone please reply')} 😭
                </Line>
              </div>
            )}
          </Card>
        ),
      };

const GRADES = ['A+', 'A', 'A', 'A-', 'B+', 'B+', 'B', 'B', 'B-', 'C+'];
/** Rows that fit at normal size; above this the card switches to compact rows. */
const RC_ROWS = 9;
/** Compact rows that fit on one card. */
const RC_COMPACT_ROWS = 21;
const RC_MAX_PAGES = 3;

/**
 * Grade by rank in the group (by messages). Small groups use the table as is. Bigger groups: A+ for the
 * top member only, and the rest of the scale spread over everyone else, so the last of 21 gets the
 * bottom grade rather than the 10th's.
 */
export function grade(rank: number, count: number): string {
  if (count <= GRADES.length) return GRADES[rank] ?? 'C';
  if (rank === 0) return GRADES[0]!;
  return GRADES[1 + Math.floor(((rank - 1) * (GRADES.length - 1)) / (count - 1))]!;
}

/** Everyone gets a row, in message order: one card if it fits, else up to 3 pages. */
export function reportPages(memberCount: number): { from: number; to: number }[] {
  if (memberCount <= RC_COMPACT_ROWS) return [{ from: 0, to: memberCount }];
  const pages = Math.min(RC_MAX_PAGES, Math.ceil(memberCount / RC_COMPACT_ROWS));
  const per = Math.min(RC_COMPACT_ROWS, Math.ceil(memberCount / pages));
  return Array.from({ length: pages }, (_, p) => ({ from: p * per, to: Math.min(memberCount, (p + 1) * per) }));
}

const reportCards = (s: Stats): SlideDef[] => {
  const count = s.members.length;
  const pages = reportPages(count);
  const compact = count > RC_ROWS;
  const left = count - pages[pages.length - 1]!.to; // groups too big for 3 pages
  return pages.map(({ from, to }, p) => ({
    id: p === 0 ? 'report' : `report-${p + 1}`,
    theme: 'paper',
    render: (n) => (
      <Card theme="paper" kicker={`Report card ${s.year}${pages.length > 1 ? ` · ${p + 1}/${pages.length}` : ''}`} footer={coverageNote(s)}>
        <div className={`rc${compact ? ' rc-compact' : ''}`}>
          <div className="rc-head">
            <span>Name</span>
            <span>Remarks</span>
            <span>Grade</span>
          </div>
          {s.members.slice(from, to).map((m, k) => (
            <div className="rc-row" key={m.name}>
              <span className="rc-name">{n(m.name, true)}</span>
              <span className="rc-award">{s.awards[m.name]?.join(' · ') ?? local('Present sir ✋', 'Present ✋')}</span>
              <span className="rc-grade">{grade(from + k, count)}</span>
            </div>
          ))}
        </div>
        {p === pages.length - 1 && (
          <Line>
            {left > 0 && <>+{num(left)} more, all present 🙋 · </>}
            {num(s.total)} messages · {count} members · {s.activeDays} active days
          </Line>
        )}
      </Card>
    ),
  }));
};

/** Seconds each slide stays up when the story plays itself (and in the video). Wordy slides get longer. */
export function slideSeconds(id: string): number {
  if (id.startsWith('report')) return 6.5;
  if (id === 'outro') return 3;
  return 4.5;
}

/** Last card of the video only: where it came from. Every shared video is an ad. */
export const outroSlide: SlideDef = {
  id: 'outro',
  theme: 'marigold',
  render: () => (
    <Card theme="marigold" kicker={`Made with ${PRODUCT_NAME}`}>
      <Big size="l">Your group next? 👀</Big>
      <Line>Upload your chat export, get your group's story in seconds.</Line>
      <div className="stack">
        <Bubble side="right">
          <b>{SITE_DOMAIN}</b>
        </Bubble>
      </div>
      {CREATOR.name && <p className="made-by">Made by {CREATOR.handle || CREATOR.name}</p>}
    </Card>
  ),
};

/** Story order. Slides without enough data are dropped, never shown empty. */
export function buildSlides(s: Stats): SlideDef[] {
  const basic = [groupYear, carried, silent, goodMorning, nightOwl, mediaMachine, comedian, starterReply, groupWords, deletedBurst]
    .map((make) => make(s))
    .filter((x): x is SlideDef => x !== null);
  return [...basic, ...reportCards(s)];
}
