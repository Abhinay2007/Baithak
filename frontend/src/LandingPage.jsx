import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import '@fontsource-variable/bricolage-grotesque';
import './landing.css';

const EASE_OUT = [0.22, 1, 0.36, 1];

const ICON_PATHS = {
  arrow: (
    <>
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </>
  ),
  check: <path d="m5 12.5 4.2 4.2L19 7" />,
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  access: (
    <>
      <circle cx="13" cy="5.5" r="2" />
      <path d="M13 9.5v5h4l1.5 4" />
      <path d="M13 14.5H8.5" />
      <circle cx="8.5" cy="16" r="4.5" />
      <path d="M17.5 18.5H20" />
    </>
  ),
  apart: (
    <>
      <circle cx="6.5" cy="12" r="2.2" />
      <circle cx="17.5" cy="12" r="2.2" />
      <path d="M12 5v14" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.9-3" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.9 3" />
      <path d="M20 20v-4h-4" />
    </>
  ),
  spark: (
    <>
      <path d="m12 3 1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3Z" />
      <path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  pause: (
    <>
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </>
  ),
  play: <path d="M8 5.5v13l11-6.5-11-6.5Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3.5 6h.01" />
      <path d="M3.5 12h.01" />
      <path d="M3.5 18h.01" />
    </>
  ),
};

function Icon({ name, size = 18, strokeWidth = 1.8 }) {
  return (
    <svg
      className="lp-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

/* ---------------------------------------------------------------------------
   Animated background: drifting marigold / rose / emerald light blooms over a
   slowly turning seating constellation. All loops stop under reduced motion.
--------------------------------------------------------------------------- */

const BG_TABLES = [
  { x: 1210, y: 150, r: 78, seats: 8, delay: 0 },
  { x: 1330, y: 610, r: 104, seats: 9, delay: 1.1 },
  { x: 210, y: 720, r: 92, seats: 8, delay: 0.5 },
  { x: 560, y: 96, r: 54, seats: 6, delay: 1.6 },
  { x: 900, y: 820, r: 66, seats: 7, delay: 0.9 },
  { x: 86, y: 400, r: 48, seats: 6, delay: 1.9 },
];

const BG_THREADS = [
  'M 1470 690 Q 1290 890 956 800',
  'M 636 86 Q 870 290 1210 200',
  'M 178 760 Q 420 640 600 470',
];

function LandingBackdrop() {
  const reduce = useReducedMotion();
  const loop = (keyframes, duration, delay = 0) => (
    reduce
      ? undefined
      : { animate: keyframes, transition: { duration, delay, repeat: Infinity, ease: 'easeInOut' } }
  );

  return (
    <div className="lp-backdrop" aria-hidden="true">
      <motion.div
        className="lp-blob lp-blob-marigold"
        {...loop({ x: [0, 90, -40, 0], y: [0, -50, 40, 0], scale: [1, 1.14, 0.94, 1] }, 26)}
      />
      <motion.div
        className="lp-blob lp-blob-rose"
        {...loop({ x: [0, -80, 50, 0], y: [0, 60, -30, 0], scale: [1, 0.92, 1.12, 1] }, 32, 2)}
      />
      <motion.div
        className="lp-blob lp-blob-teal"
        {...loop({ x: [0, 60, -60, 0], y: [0, 40, -40, 0], scale: [1, 1.08, 0.96, 1] }, 28, 1)}
      />

      <svg className="lp-constellation" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <radialGradient id="lpSeatGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#d2b37e" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#d2b37e" stopOpacity="0" />
          </radialGradient>
        </defs>

        {BG_TABLES.map((table, tableIndex) => (
          <g key={tableIndex} transform={`translate(${table.x} ${table.y})`}>
            <circle r={table.r} fill="none" stroke="rgba(241, 234, 220, 0.08)" strokeWidth="1" />
            <motion.circle
              r={table.r}
              fill="none"
              stroke="rgba(201, 166, 107, 0.3)"
              strokeWidth="1.1"
              strokeDasharray="3 11"
              strokeLinecap="round"
              style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
              {...(reduce
                ? {}
                : {
                    animate: { rotate: 360 },
                    transition: { duration: 70 + tableIndex * 12, repeat: Infinity, ease: 'linear' },
                  })}
            />
            <circle r="4" fill="rgba(241, 234, 220, 0.22)" />
            {Array.from({ length: table.seats }, (_, seatIndex) => {
              const angle = (seatIndex / table.seats) * Math.PI * 2 - Math.PI / 2;
              const cx = Math.cos(angle) * (table.r + 20);
              const cy = Math.sin(angle) * (table.r + 20);
              const rose = (seatIndex + tableIndex) % 4 === 0;
              return (
                <g key={seatIndex}>
                  {!reduce && (
                    <motion.circle
                      cx={cx}
                      cy={cy}
                      r="14"
                      fill="url(#lpSeatGlow)"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: [0, 0.55, 0] }}
                      transition={{
                        duration: 4.5,
                        repeat: Infinity,
                        ease: 'easeInOut',
                        delay: table.delay + seatIndex * 0.35,
                      }}
                    />
                  )}
                  <motion.circle
                    cx={cx}
                    cy={cy}
                    r="4.2"
                    fill={rose ? '#c88c76' : '#c9a66b'}
                    initial={{ opacity: 0.35 }}
                    animate={reduce ? { opacity: 0.55 } : { opacity: [0.28, 0.9, 0.28] }}
                    transition={
                      reduce
                        ? undefined
                        : {
                            duration: 4.5,
                            repeat: Infinity,
                            ease: 'easeInOut',
                            delay: table.delay + seatIndex * 0.35,
                          }
                    }
                  />
                </g>
              );
            })}
          </g>
        ))}

        {BG_THREADS.map((d, index) => (
          <motion.path
            key={d}
            d={d}
            fill="none"
            stroke="rgba(201, 166, 107, 0.24)"
            strokeWidth="1.2"
            strokeLinecap="round"
            strokeDasharray="6 12"
            initial={reduce ? { opacity: 0.35 } : { pathLength: 0.2, opacity: 0.25 }}
            animate={reduce ? { opacity: 0.35 } : { pathLength: [0.15, 0.85, 0.15], opacity: [0.15, 0.6, 0.15] }}
            transition={reduce ? undefined : { duration: 12, repeat: Infinity, ease: 'easeInOut', delay: index * 2.4 }}
          />
        ))}
      </svg>

      <div className="lp-grain" />
      <div className="lp-vignette" />
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Hero demo: guests move from a messy list into three solved tables.
--------------------------------------------------------------------------- */

const DEMO_TABLES = [
  { id: '07', cx: 104, cy: 112, r: 30, angles: [225, 315, 45, 135], accessible: true },
  { id: '08', cx: 316, cy: 112, r: 30, angles: [225, 315, 45, 135], accessible: false },
  { id: '09', cx: 210, cy: 284, r: 30, angles: [225, 315, 45, 135], accessible: false },
];
const DEMO_SEAT_RADIUS = 62;

const DEMO_GUESTS = [
  { id: 'asha', name: 'Asha', initial: 'A', tone: 'marigold', table: 0, seat: 0, scatter: { x: 92, y: 54 }, together: 'rohan' },
  { id: 'rohan', name: 'Rohan', initial: 'R', tone: 'rose', table: 0, seat: 1, scatter: { x: 216, y: 48 }, together: 'asha', wheelchair: true },
  { id: 'simran', name: 'Simran', initial: 'S', tone: 'teal', table: 0, seat: 2, scatter: { x: 358, y: 82 } },
  { id: 'kabir', name: 'Kabir', initial: 'K', tone: 'cream', table: 0, seat: 3, scatter: { x: 252, y: 112 }, apartFrom: 'dev' },
  { id: 'dev', name: 'Dev', initial: 'D', tone: 'marigold', table: 1, seat: 0, scatter: { x: 322, y: 178 }, apartFrom: 'kabir' },
  { id: 'arjun', name: 'Arjun', initial: 'A', tone: 'teal', table: 1, seat: 1, scatter: { x: 368, y: 292 } },
  { id: 'isha', name: 'Isha', initial: 'I', tone: 'cream', table: 1, seat: 2, scatter: { x: 270, y: 338 } },
  { id: 'tara', name: 'Tara', initial: 'T', tone: 'rose', table: 1, seat: 3, scatter: { x: 140, y: 336 } },
  { id: 'neha', name: 'Neha', initial: 'N', tone: 'teal', table: 2, seat: 0, scatter: { x: 60, y: 244 }, together: 'vikram' },
  { id: 'vikram', name: 'Vikram', initial: 'V', tone: 'cream', table: 2, seat: 1, scatter: { x: 66, y: 140 }, together: 'neha' },
  { id: 'meera', name: 'Meera', initial: 'M', tone: 'marigold', table: 2, seat: 2, scatter: { x: 168, y: 196 } },
  { id: 'om', name: 'Om', initial: 'O', tone: 'rose', table: 2, seat: 3, scatter: { x: 260, y: 236 } },
];

const DEMO_GUEST_BY_ID = new Map(DEMO_GUESTS.map((guest) => [guest.id, guest]));

function solvedSeatPosition(guest) {
  const table = DEMO_TABLES[guest.table];
  const angle = (table.angles[guest.seat] * Math.PI) / 180;
  return {
    x: table.cx + Math.cos(angle) * DEMO_SEAT_RADIUS,
    y: table.cy + Math.sin(angle) * DEMO_SEAT_RADIUS,
  };
}

const SOLVED_POSITIONS = new Map(
  DEMO_GUESTS.map((guest) => [guest.id, solvedSeatPosition(guest)]),
);

const DEMO_TOGETHER_THREADS = (() => {
  const seen = new Set();
  const threads = [];
  DEMO_GUESTS.forEach((guest) => {
    if (!guest.together) return;
    const pairKey = [guest.id, guest.together].sort().join('-');
    if (seen.has(pairKey)) return;
    seen.add(pairKey);
    const first = SOLVED_POSITIONS.get(guest.id);
    const second = SOLVED_POSITIONS.get(guest.together);
    const midX = (first.x + second.x) / 2;
    const midY = Math.min(first.y, second.y) - 32;
    threads.push({
      key: pairKey,
      d: `M ${first.x.toFixed(1)} ${first.y.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${second.x.toFixed(1)} ${second.y.toFixed(1)}`,
    });
  });
  return threads;
})();

const DEMO_CONFLICT_PATH = (() => {
  const kabir = DEMO_GUEST_BY_ID.get('kabir').scatter;
  const dev = DEMO_GUEST_BY_ID.get('dev').scatter;
  const midX = (kabir.x + dev.x) / 2 + 22;
  const midY = (kabir.y + dev.y) / 2 - 16;
  return {
    d: `M ${kabir.x} ${kabir.y} Q ${midX - 10} ${midY} ${dev.x} ${dev.y}`,
    badgeX: midX - 2,
    badgeY: midY - 2,
  };
})();

const DEMO_STATUS = {
  messy: {
    tone: 'warn',
    text: '12 guests, 3 tables — rules not checked yet',
  },
  solving: {
    tone: 'busy',
    text: 'Checking capacity, access and apart pairs…',
  },
  solved: {
    tone: 'ok',
    text: 'Solved — every hard rule held',
  },
};

function SolveDemo() {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState('messy');
  const [userPaused, setUserPaused] = useState(false);
  const paused = reduce || userPaused;

  useEffect(() => {
    if (reduce) {
      setPhase('solved');
    }
  }, [reduce]);

  useEffect(() => {
    if (reduce || userPaused) return undefined;
    const next = { messy: 'solving', solving: 'solved', solved: 'messy' }[phase];
    const delay = { messy: 1900, solving: 1300, solved: 3600 }[phase];
    const timer = setTimeout(() => setPhase(next), delay);
    return () => clearTimeout(timer);
  }, [phase, reduce, userPaused]);

  const solved = phase === 'solved';
  const status = DEMO_STATUS[phase];

  const statusLabel = phase === 'messy'
    ? 'The guest list is scattered and the rules are unchecked.'
    : phase === 'solving'
      ? 'Baithak is checking capacity, wheelchair access and keep-apart pairs.'
      : 'Solved. Asha and Rohan sit together at accessible Table 07. Neha and Vikram sit together at Table 09. Kabir and Dev sit at different tables.';

  return (
    <div className="lp-demo">
      <div className="lp-demo-head">
        <div className="lp-demo-title">
          <span className="lp-demo-live" aria-hidden="true" />
          <span>Live seating solve</span>
        </div>
        <div className="lp-demo-head-actions">
          <span className="lp-demo-rule-count">3 hard rules</span>
          {!reduce && (
            <button
              type="button"
              className="lp-demo-toggle"
              onClick={() => setUserPaused((value) => !value)}
              aria-label={userPaused ? 'Play seating animation' : 'Pause seating animation'}
              aria-pressed={userPaused}
            >
              <Icon name={userPaused ? 'play' : 'pause'} size={13} strokeWidth={2} />
            </button>
          )}
        </div>
      </div>

      <div className="lp-demo-stage" aria-hidden="true">
        <svg className="lp-demo-svg" viewBox="0 0 420 380" preserveAspectRatio="xMidYMid meet">
          {DEMO_TABLES.map((table) => (
            <g key={table.id}>
              <motion.circle
                cx={table.cx}
                cy={table.cy}
                r={table.r + 16}
                fill="rgba(201, 166, 107, 0.05)"
                animate={
                  reduce
                    ? { opacity: 0.5 }
                    : solved
                      ? { opacity: [0.45, 0.9, 0.45] }
                      : { opacity: 0.3 }
                }
                transition={reduce ? undefined : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
              />
              <circle
                cx={table.cx}
                cy={table.cy}
                r={table.r}
                fill="#16241f"
                stroke={table.accessible ? 'rgba(201, 166, 107, 0.62)' : 'rgba(241, 234, 220, 0.24)'}
                strokeWidth="1.3"
              />
              <circle
                cx={table.cx}
                cy={table.cy}
                r={table.r - 7}
                fill="none"
                stroke="rgba(201, 166, 107, 0.24)"
                strokeWidth="0.8"
                strokeDasharray="2 5"
              />
              <text x={table.cx} y={table.cy + 1} textAnchor="middle" className="lp-demo-table-number">
                {table.id}
              </text>
              <text x={table.cx} y={table.cy + 12} textAnchor="middle" className="lp-demo-table-sub">
                {table.accessible ? 'accessible' : 'guests'}
              </text>
            </g>
          ))}

          <motion.path
            d={DEMO_CONFLICT_PATH.d}
            fill="none"
            stroke="#c98f7c"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="4 5"
            initial={false}
            animate={{ opacity: solved ? 0 : 0.85 }}
            transition={reduce ? { duration: 0 } : { duration: 0.35 }}
          />
          <motion.g
            initial={false}
            animate={{ opacity: solved ? 0 : 1 }}
            transition={reduce ? { duration: 0 } : { duration: 0.3 }}
          >
            <circle cx={DEMO_CONFLICT_PATH.badgeX} cy={DEMO_CONFLICT_PATH.badgeY} r="9" fill="#2b1c18" stroke="#c98f7c" strokeWidth="1.2" />
            <path
              d={`M ${DEMO_CONFLICT_PATH.badgeX - 3.2} ${DEMO_CONFLICT_PATH.badgeY - 3.2} l 6.4 6.4 M ${DEMO_CONFLICT_PATH.badgeX + 3.2} ${DEMO_CONFLICT_PATH.badgeY - 3.2} l -6.4 6.4`}
              stroke="#c98f7c"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </motion.g>

          {DEMO_TOGETHER_THREADS.map((thread, index) => (
            <motion.path
              key={thread.key}
              d={thread.d}
              fill="none"
              stroke="#c9a66b"
              strokeWidth="1.7"
              strokeLinecap="round"
              initial={false}
              animate={{ pathLength: solved ? 1 : 0, opacity: solved ? 0.95 : 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.55, delay: solved ? 0.35 + index * 0.14 : 0, ease: EASE_OUT }}
            />
          ))}

          {phase === 'solving' && !reduce && (
            <motion.rect
              x="-90"
              y="0"
              width="90"
              height="380"
              fill="url(#lpScanGradient)"
              initial={{ x: -90 }}
              animate={{ x: 470 }}
              transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
            />
          )}
          <defs>
            <linearGradient id="lpScanGradient" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0%" stopColor="#c9a66b" stopOpacity="0" />
              <stop offset="50%" stopColor="#d2b37e" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#c9a66b" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>

        {DEMO_GUESTS.map((guest, index) => {
          const settled = solved ? SOLVED_POSITIONS.get(guest.id) : guest.scatter;
          const isAccessibleSeat = solved && guest.wheelchair;
          const inConflict = !solved && guest.apartFrom;
          const chipClass = [
            'lp-chip',
            `lp-chip-${guest.tone}`,
            isAccessibleSeat ? 'lp-chip-accessible' : '',
            inConflict ? 'lp-chip-conflict' : '',
          ].filter(Boolean).join(' ');

          return (
            <motion.div
              key={guest.id}
              className={chipClass}
              initial={false}
              animate={{
                left: `${(settled.x / 420) * 100}%`,
                top: `${(settled.y / 380) * 100}%`,
                opacity: phase === 'solving' ? 0.72 : 1,
              }}
              transition={
                reduce
                  ? { duration: 0 }
                  : solved
                    ? { type: 'spring', stiffness: 240, damping: 24, mass: 0.7, delay: index * 0.035 }
                    : { duration: 0.55, ease: EASE_OUT }
              }
            >
              <span className="lp-chip-avatar">{guest.initial}</span>
              <span className="lp-chip-name">{guest.name}</span>
              {isAccessibleSeat && (
                <span className="lp-chip-access">
                  <Icon name="access" size={11} strokeWidth={2.1} />
                </span>
              )}
            </motion.div>
          );
        })}
      </div>

      <div className="lp-demo-foot">
        <div className={`lp-demo-status lp-demo-status-${status.tone}`}>
          {status.tone === 'ok' ? (
            <span className="lp-demo-status-icon"><Icon name="check" size={12} strokeWidth={2.4} /></span>
          ) : (
            <span className="lp-demo-status-dot" />
          )}
          <span>{status.text}</span>
        </div>
        <div className="lp-demo-legend">
          <span><i className="lp-legend-line lp-legend-together" />Together</span>
          <span><i className="lp-legend-line lp-legend-apart" />Apart</span>
        </div>
      </div>
      <p className="lp-sr-only">
        {statusLabel} Animated example using 12 guests across three tables; it loops automatically unless paused.
      </p>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Landing content
--------------------------------------------------------------------------- */

const PROBLEMS = [
  {
    id: 'chaos',
    index: '01',
    icon: 'users',
    tag: '400 guests',
    title: 'The guest list is chaos',
    copy: 'Households, plus-ones, elders, cousins and aunties — spread across spreadsheets, WhatsApp chats and someone’s memory. One missed name throws off the whole room.',
  },
  {
    id: 'access',
    index: '02',
    icon: 'access',
    tag: 'Access',
    title: 'Wheelchair access gets left to chance',
    copy: 'A wheelchair user placed at a table without step-free access — or routed through a crowded aisle — is not a small detail. It can spoil a guest’s whole evening.',
  },
  {
    id: 'relations',
    index: '03',
    icon: 'apart',
    tag: 'Relationships',
    title: 'Every relationship pulls a different way',
    copy: 'Sit the Mehtas together. Keep Kabir and Dev apart. Put Nani away from the loudspeakers. With 400 guests, the combinations do not fit in one person’s head.',
  },
  {
    id: 'rework',
    index: '04',
    icon: 'clock',
    tag: 'Last-minute changes',
    title: 'Re-doing it becomes a midnight nightmare',
    copy: 'One late RSVP, one new plus-one, one cousin who is suddenly not coming — and the chart you spent a week on has to be renegotiated all over again.',
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Paste your guest list',
    copy: 'Drop in a CSV with names, households, access needs and relationship IDs — the same guest list you already keep for the wedding.',
  },
  {
    number: '02',
    title: 'Mark what matters',
    copy: 'Flag who must sit together, who must stay apart, who needs wheelchair access, and any zone preferences like near the door or away from the stage.',
  },
  {
    number: '03',
    title: 'Solve, then re-solve',
    copy: 'The solver searches the whole room for the best balanced plan. Late guest added? Re-solve and it keeps everyone else where they were as far as possible.',
  },
];

const HARD_RULES = [
  'No table is ever filled past its capacity.',
  'Wheelchair users are seated only at wheelchair-accessible tables.',
  'Guests marked to avoid each other never share a table.',
];

const SOFT_RULES = [
  'Friends and families who should sit together are placed together.',
  'Table zone tags match guest preferences, like near-door or warm.',
  'Personal avoid-zone notes are honoured wherever the room allows.',
];

function LandingNav({ onTry }) {
  const reduce = useReducedMotion();
  return (
    <header className="lp-nav">
      <div className="lp-wrap lp-nav-inner">
        <a className="lp-brand" href="#top" aria-label="Baithak home">
          <span className="lp-brand-mark" aria-hidden="true">B</span>
          <span className="lp-brand-copy">
            <span className="lp-brand-name">Baithak</span>
            <span className="lp-brand-tag">Seating, sorted.</span>
          </span>
        </a>

        <nav className="lp-nav-links" aria-label="On this page">
          <a href="#problem">The problem</a>
          <a href="#how">How it works</a>
          <a href="#promise">The promise</a>
        </nav>

        <motion.button
          type="button"
          className="lp-btn lp-btn-primary lp-btn-nav"
          onClick={onTry}
          whileHover={reduce ? undefined : { y: -2 }}
          whileTap={reduce ? undefined : { scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 420, damping: 24 }}
        >
          <span>Try Baithak</span>
          <Icon name="arrow" size={16} strokeWidth={2.1} />
        </motion.button>
      </div>
    </header>
  );
}

function LandingContent({ onTry }) {
  const reduce = useReducedMotion();

  const stagger = {
    hidden: {},
    show: { transition: { staggerChildren: reduce ? 0 : 0.085, delayChildren: reduce ? 0 : 0.08 } },
  };
  const rise = {
    hidden: reduce ? { opacity: 0 } : { opacity: 0, y: 24 },
    show: {
      opacity: 1,
      y: 0,
      transition: { duration: reduce ? 0.01 : 0.72, ease: EASE_OUT },
    },
  };

  const hoverLift = reduce ? undefined : { y: -4 };
  const tapPress = reduce ? undefined : { scale: 0.97 };

  return (
    <>
      <section className="lp-hero" id="top" aria-labelledby="lp-hero-title">
        <div className="lp-wrap lp-hero-grid">
          <motion.div className="lp-hero-copy" variants={stagger} initial="hidden" animate="show">
            <motion.p className="lp-eyebrow" variants={rise}>
              <span className="lp-eyebrow-mark" aria-hidden="true" />
              Seating planner for 400-guest Indian weddings
            </motion.p>

            <motion.h1 id="lp-hero-title" className="lp-hero-title" variants={rise}>
              Seating for 400, without the <span className="lp-highlight">family drama.</span>
            </motion.h1>

            <motion.p className="lp-hero-lede" variants={rise}>
              Baithak turns your guest list into a seating plan that gets wheelchair access right,
              seats families together, keeps feuding relatives apart, and balances every preference —
              in seconds, not weeks.
            </motion.p>

            <motion.div className="lp-hero-actions" variants={rise}>
              <motion.button
                type="button"
                className="lp-btn lp-btn-primary lp-btn-large"
                onClick={onTry}
                whileHover={hoverLift}
                whileTap={tapPress}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              >
                <span>Try Baithak</span>
                <span className="lp-btn-arrow" aria-hidden="true">
                  <Icon name="arrow" size={18} strokeWidth={2.1} />
                </span>
              </motion.button>
              <a className="lp-btn lp-btn-ghost lp-btn-large" href="#problem">
                See the problem
              </a>
            </motion.div>

            <motion.ul className="lp-hero-facts" variants={rise} aria-label="At a glance">
              <li><Icon name="check" size={15} strokeWidth={2.2} />Up to 400 guests</li>
              <li><Icon name="check" size={15} strokeWidth={2.2} />3 hard rules, never broken</li>
              <li><Icon name="check" size={15} strokeWidth={2.2} />Free, no sign-up</li>
            </motion.ul>
          </motion.div>

          <motion.div
            className="lp-hero-visual"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 30, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: reduce ? 0.01 : 0.9, ease: EASE_OUT, delay: reduce ? 0 : 0.28 }}
          >
            <SolveDemo />
          </motion.div>
        </div>
      </section>

      <section className="lp-section lp-problem" id="problem" aria-labelledby="lp-problem-title">
        <div className="lp-wrap">
          <div className="lp-section-head">
            <p className="lp-kicker">The problem</p>
            <h2 id="lp-problem-title">
              A wedding seating chart is a 400-piece puzzle <em>with feelings.</em>
            </h2>
            <p className="lp-section-lede">
              On paper it is one spreadsheet. In reality it is a tangle of relationships, access needs
              and half-remembered promises — and one wrong table can sour the whole evening.
            </p>
          </div>

          <div className="lp-problem-grid">
            {PROBLEMS.map((problem) => (
              <motion.article
                className="lp-problem-card"
                key={problem.id}
                whileHover={reduce ? undefined : { y: -4 }}
                transition={{ type: 'spring', stiffness: 340, damping: 26 }}
              >
                <div className="lp-problem-card-top">
                  <span className="lp-problem-icon" aria-hidden="true">
                    <Icon name={problem.icon} size={20} />
                  </span>
                  <span className="lp-problem-index" aria-hidden="true">{problem.index}</span>
                </div>
                <span className="lp-problem-tag">{problem.tag}</span>
                <h3>{problem.title}</h3>
                <p>{problem.copy}</p>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section lp-how" id="how" aria-labelledby="lp-how-title">
        <div className="lp-wrap">
          <div className="lp-section-head">
            <p className="lp-kicker">How Baithak works</p>
            <h2 id="lp-how-title">From guest list to seating plan in <em>three moves.</em></h2>
            <p className="lp-section-lede">
              No new spreadsheet to learn. Bring the list you already have and let the solver do the
              juggling.
            </p>
          </div>

          <div className="lp-steps">
            <motion.article className="lp-step" whileHover={reduce ? undefined : { y: -4 }} transition={{ type: 'spring', stiffness: 340, damping: 26 }}>
              <div className="lp-step-visual lp-step-csv" aria-hidden="true">
                <div className="lp-mock-bar">
                  <span className="lp-mock-dot" />
                  <span className="lp-mock-filename">guests.csv</span>
                </div>
                <div className="lp-csv-row lp-csv-head">
                  <span>name</span><span>access</span><span>together</span><span>avoid</span>
                </div>
                <div className="lp-csv-row">
                  <span>Asha</span><span>—</span><span>Rohan</span><span>—</span>
                </div>
                <div className="lp-csv-row lp-csv-row-hi">
                  <span>Rohan</span><span className="lp-csv-yes">yes</span><span>Asha</span><span>—</span>
                </div>
                <div className="lp-csv-row">
                  <span>Kabir</span><span>—</span><span>—</span><span>Dev</span>
                </div>
                <div className="lp-csv-row">
                  <span>Nani</span><span>—</span><span>—</span><span>stage</span>
                </div>
              </div>
              <span className="lp-step-number">01</span>
              <h3>{STEPS[0].title}</h3>
              <p>{STEPS[0].copy}</p>
            </motion.article>

            <motion.article className="lp-step" whileHover={reduce ? undefined : { y: -4 }} transition={{ type: 'spring', stiffness: 340, damping: 26 }}>
              <div className="lp-step-visual lp-step-rules" aria-hidden="true">
                <span className="lp-rule-chip lp-rule-chip-gold"><Icon name="users" size={14} /> Asha ↔ Rohan · together</span>
                <span className="lp-rule-chip lp-rule-chip-marigold"><Icon name="access" size={14} /> Rohan · wheelchair access</span>
                <span className="lp-rule-chip lp-rule-chip-rose"><Icon name="apart" size={14} /> Kabir ⊘ Dev · keep apart</span>
                <span className="lp-rule-chip lp-rule-chip-teal"><Icon name="pin" size={14} /> Nani · avoid stage speakers</span>
              </div>
              <span className="lp-step-number">02</span>
              <h3>{STEPS[1].title}</h3>
              <p>{STEPS[1].copy}</p>
            </motion.article>

            <motion.article className="lp-step" whileHover={reduce ? undefined : { y: -4 }} transition={{ type: 'spring', stiffness: 340, damping: 26 }}>
              <div className="lp-step-visual lp-step-result" aria-hidden="true">
                <div className="lp-result-head">
                  <div>
                    <span className="lp-result-kicker">Table 07 · Accessible</span>
                    <strong>4 / 8 seats</strong>
                  </div>
                  <span className="lp-result-badge"><Icon name="check" size={12} strokeWidth={2.4} /> Rules held</span>
                </div>
                <div className="lp-result-seats">
                  <span className="lp-result-seat">AM</span>
                  <span className="lp-result-seat lp-result-seat-access">RM <Icon name="access" size={10} strokeWidth={2.2} /></span>
                  <span className="lp-result-seat">SK</span>
                  <span className="lp-result-seat">KS</span>
                  <span className="lp-result-empty" />
                  <span className="lp-result-empty" />
                </div>
                <div className="lp-result-foot">
                  <span><Icon name="refresh" size={12} /> Late guest added</span>
                  <span>3 moved · still valid</span>
                </div>
              </div>
              <span className="lp-step-number">03</span>
              <h3>{STEPS[2].title}</h3>
              <p>{STEPS[2].copy}</p>
            </motion.article>
          </div>
        </div>
      </section>

      <section className="lp-section lp-promise" id="promise" aria-labelledby="lp-promise-title">
        <div className="lp-wrap">
          <div className="lp-section-head">
            <p className="lp-kicker">The promise</p>
            <h2 id="lp-promise-title">Hard rules are never broken. <em>Soft preferences are balanced.</em></h2>
            <p className="lp-section-lede">
              Most seating tools ask you to pick what to sacrifice. Baithak keeps the non-negotiables
              fixed and finds the best possible arrangement around them.
            </p>
          </div>

          <div className="lp-promise-grid">
            <article className="lp-promise-card lp-promise-hard">
              <span className="lp-promise-tag">
                <Icon name="check" size={14} strokeWidth={2.4} />
                Hard rules · guaranteed
              </span>
              <h3>Three lines Baithak will never cross.</h3>
              <ul>
                {HARD_RULES.map((rule) => (
                  <li key={rule}>
                    <span className="lp-promise-check" aria-hidden="true"><Icon name="check" size={14} strokeWidth={2.5} /></span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </article>

            <article className="lp-promise-card lp-promise-soft">
              <span className="lp-promise-tag">
                <Icon name="spark" size={14} />
                Soft preferences · optimized
              </span>
              <h3>Every preference gets weighed, not ignored.</h3>
              <ul>
                {SOFT_RULES.map((rule) => (
                  <li key={rule}>
                    <span className="lp-promise-spark" aria-hidden="true"><Icon name="spark" size={14} /></span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>

          <p className="lp-promise-note">
            <span className="lp-promise-note-icon" aria-hidden="true"><Icon name="spark" size={16} /></span>
            <span>
              If your rules contradict each other — like marking a pair both together and apart —
              Baithak tells you plainly instead of quietly breaking one.
            </span>
          </p>
        </div>
      </section>

      <section className="lp-cta" aria-labelledby="lp-cta-title">
        <div className="lp-wrap lp-cta-inner">
          <p className="lp-kicker">Ready when you are</p>
          <h2 id="lp-cta-title">Give every guest <span className="lp-highlight">the right seat.</span></h2>
          <p className="lp-cta-copy">
            Open the planner, paste a guest list, and watch the seating plan sort itself out — with
            every hard rule held.
          </p>
          <motion.button
            type="button"
            className="lp-btn lp-btn-primary lp-btn-xl"
            onClick={onTry}
            whileHover={hoverLift}
            whileTap={tapPress}
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
          >
            <span>Try Baithak</span>
            <span className="lp-btn-arrow" aria-hidden="true">
              <Icon name="arrow" size={19} strokeWidth={2.1} />
            </span>
          </motion.button>
          <p className="lp-cta-meta">Free · No sign-up · Works in your browser</p>
        </div>
      </section>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <span className="lp-brand lp-footer-brand">
            <span className="lp-brand-mark" aria-hidden="true">B</span>
            <span className="lp-brand-name">Baithak</span>
          </span>
          <span className="lp-footer-copy">Seating, sorted for the people you love.</span>
        </div>
      </footer>
    </>
  );
}

export default function LandingPage({ onTry }) {
  useEffect(() => {
    document.documentElement.classList.add('lp-html');
    document.body.classList.add('lp-body');
    return () => {
      document.documentElement.classList.remove('lp-html');
      document.body.classList.remove('lp-body');
    };
  }, []);

  return (
    <div className="lp" id="lp-root">
      <a className="lp-skip" href="#lp-main">Skip to content</a>
      <LandingBackdrop />
      <LandingNav onTry={onTry} />
      <main id="lp-main" className="lp-main">
        <LandingContent onTry={onTry} />
      </main>
    </div>
  );
}
