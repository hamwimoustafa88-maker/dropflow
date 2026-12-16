// SPDX-License-Identifier: GPL-3.0-or-later
// Numbered steps for the guide pages (one card per browser or platform). Server-rendered, no script.

export function GuideCards({ groups }: { groups: { id: string; name: string; steps: string[] }[] }) {
  return (
    <div className="mt-12 grid gap-4 lg:grid-cols-3">
      {groups.map((g) => (
        <section key={g.id} id={g.id} className="glass scroll-mt-24 rounded-4xl p-6" aria-labelledby={`${g.id}-h`} data-testid="guide-card">
          <h2 id={`${g.id}-h`} className="text-xl font-bold">
            {g.name}
          </h2>
          <ol className="mt-5 grid gap-4">
            {g.steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span aria-hidden="true" className="step-dot grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold text-on-primary">
                  {i + 1}
                </span>
                <span className="pt-1">{s}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

/** A plain drawing of a browser's network list where every row is the same site: no other product's interface. */
export function NetworkIllustration() {
  const rows = [0, 1, 2, 3, 4];
  return (
    <svg viewBox="0 0 360 200" className="h-auto w-full max-w-md" aria-hidden="true">
      <rect x="1" y="1" width="358" height="198" rx="18" fill="var(--surface)" stroke="var(--border)" strokeWidth="2" />
      <circle cx="22" cy="20" r="5" fill="var(--border)" />
      <circle cx="38" cy="20" r="5" fill="var(--border)" />
      <circle cx="54" cy="20" r="5" fill="var(--border)" />
      <rect x="76" y="12" width="200" height="16" rx="8" fill="var(--surface-2)" />
      <line x1="1" y1="40" x2="359" y2="40" stroke="var(--border)" strokeWidth="2" />
      {rows.map((i) => (
        <g key={i} transform={`translate(0 ${54 + i * 28})`}>
          <rect x="20" y="0" width={120 + ((i * 37) % 60)} height="12" rx="6" fill="var(--surface-2)" />
          <rect x="200" y="0" width="96" height="12" rx="6" fill="var(--primary-soft)" />
          <circle cx="322" cy="6" r="9" fill="var(--ok)" />
          <path d="m317.5 6 3 3 5-6" fill="none" stroke="var(--on-ok)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
    </svg>
  );
}
