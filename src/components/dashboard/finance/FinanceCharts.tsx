"use client";

import { useId, useState } from "react";

/**
 * Les graphiques de la page Finance.
 *
 * `AreaTrendChart` part toujours de zero : un profit negatif sortirait
 * du cadre. Ces courbes placent le zero ou il faut et laissent un trou
 * quand une valeur n'existe pas (un taux sans commande).
 */

type Serie = { name: string; color: string; data: (number | null)[] };

function Legende({ series }: { series: { name: string; color: string }[] }) {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1">
      {series.map((s) => (
        <span key={s.name} className="flex items-center gap-1.5 text-[12px] text-gray-600">
          <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
          {s.name}
        </span>
      ))}
    </div>
  );
}

function Axe({ labels }: { labels: string[] }) {
  const pas = Math.max(1, Math.ceil(labels.length / 7));
  return (
    <div className="mt-1.5 flex justify-between text-[11px] text-gray-400">
      {labels.map((l, i) =>
        i % pas === 0 || i === labels.length - 1 ? (
          <span key={i} className="truncate">
            {l}
          </span>
        ) : null
      )}
    </div>
  );
}

export function LineChart({
  labels,
  series,
  format,
  height = 200,
}: {
  labels: string[];
  series: Serie[];
  format: (n: number) => string;
  height?: number;
}) {
  const [survol, setSurvol] = useState<number | null>(null);
  const id = useId().replace(/:/g, "");
  const W = 600;
  const H = height;
  const valeurs = series.flatMap((s) => s.data.filter((v): v is number => v !== null));
  const max = Math.max(0, ...valeurs);
  const min = Math.min(0, ...valeurs);
  const etendue = max - min || 1;
  const n = labels.length;
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - ((v - min) / etendue) * H;

  /** Les morceaux continus d'une serie : un trou coupe la courbe. */
  const morceaux = (data: (number | null)[]) => {
    const liste: { i: number; v: number }[][] = [];
    let courant: { i: number; v: number }[] = [];
    data.forEach((v, i) => {
      if (v === null) {
        if (courant.length) liste.push(courant);
        courant = [];
      } else courant.push({ i, v });
    });
    if (courant.length) liste.push(courant);
    return liste;
  };
  const ligne = (m: { i: number; v: number }[]) =>
    m.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const aire = (m: { i: number; v: number }[]) =>
    `${ligne(m)} L${x(m[m.length - 1].i).toFixed(1)},${y(0).toFixed(1)} L${x(m[0].i).toFixed(1)},${y(0).toFixed(1)} Z`;

  const graduations = [max, min + etendue / 2, min].filter((v, i, t) => t.indexOf(v) === i);
  const point = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100);

  return (
    <div>
      <Legende series={series} />
      <div className="flex gap-2">
        <div className="relative w-14 shrink-0 font-mono text-[10px] text-gray-400" style={{ height: H }}>
          {graduations.map((v) => (
            <span key={v} className="absolute right-0 -translate-y-1/2 truncate" style={{ top: `${(y(v) / H) * 100}%` }}>
              {format(v)}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
        <div className="relative" style={{ height: H }} onMouseLeave={() => setSurvol(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block w-full overflow-visible" style={{ height: H }}>
            <defs>
              {series.map((s, k) => (
                <linearGradient key={s.name} id={`${id}-${k}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity="0.14" />
                  <stop offset="100%" stopColor={s.color} stopOpacity="0" />
                </linearGradient>
              ))}
            </defs>
            {[0, 0.5, 1].map((f) => (
              <line key={f} x1={0} x2={W} y1={H * f} y2={H * f} stroke="#f3f4f6" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            ))}
            {min < 0 && (
              <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#d1d5db" strokeDasharray="4 4" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            )}
            {series.map((s, k) =>
              morceaux(s.data).map((m, j) =>
                // Une seule aire, sous la premiere courbe : plusieurs se brouilleraient.
                k === 0 && m.length > 1 ? <path key={`${s.name}-a${j}`} d={aire(m)} fill={`url(#${id}-${k})`} stroke="none" /> : null
              )
            )}
            {series.map((s) =>
              morceaux(s.data).map((m, j) => (
                <path
                  key={`${s.name}-l${j}`}
                  d={ligne(m)}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2.25}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))
            )}
            {survol !== null && (
              <line x1={x(survol)} x2={x(survol)} y1={0} y2={H} stroke="#9ca3af" strokeDasharray="3 3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            )}
            {labels.map((_, i) => (
              <rect
                key={i}
                x={n <= 1 ? 0 : x(i) - W / (n - 1) / 2}
                y={0}
                width={n <= 1 ? W : W / (n - 1)}
                height={H}
                fill="transparent"
                onMouseEnter={() => setSurvol(i)}
              />
            ))}
          </svg>
          {/* Les points sont en HTML : ils restent ronds quand le graphique s'etire. */}
          {series.map((s) =>
            s.data.map((v, i) =>
              v === null || (n > 31 && survol !== i) ? null : (
                <span
                  key={`${s.name}-${i}`}
                  className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm transition-all ${
                    survol === i ? "h-3 w-3" : "h-2 w-2"
                  }`}
                  style={{ left: `${point(i)}%`, top: `${(y(v) / H) * 100}%`, background: s.color }}
                />
              )
            )
          )}
          {survol !== null && (
            <div
              className="pointer-events-none absolute top-0 z-10 min-w-[150px] rounded-lg border border-gray-200 bg-white/95 px-3 py-2 shadow-lg backdrop-blur"
              style={
                point(survol) > 60
                  ? { right: `${100 - point(survol)}%`, marginRight: 12 }
                  : { left: `${point(survol)}%`, marginLeft: 12 }
              }
            >
              <p className="mb-1 text-[11px] font-semibold text-gray-900">{labels[survol]}</p>
              {series.map((s) => (
                <p key={s.name} className="flex items-center justify-between gap-3 text-[11px] text-gray-500">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
                    {s.name}
                  </span>
                  <span className="font-mono font-semibold text-gray-900">
                    {s.data[survol] === null ? "—" : format(s.data[survol] as number)}
                  </span>
                </p>
              ))}
            </div>
          )}
        </div>
        <Axe labels={labels} />
        </div>
      </div>
    </div>
  );
}

/** Barres empilees : la part de chaque charge, periode par periode. */
export function StackedBars({
  labels,
  series,
  format,
  height = 180,
}: {
  labels: string[];
  series: { name: string; color: string; data: number[] }[];
  format: (n: number) => string;
  height?: number;
}) {
  const totaux = labels.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.data[i] ?? 0), 0));
  const max = Math.max(1, ...totaux);
  return (
    <div>
      <Legende series={series} />
      <div className="flex items-end gap-[3px]" style={{ height }}>
        {labels.map((l, i) => (
          <div
            key={i}
            title={[l, ...series.map((s) => `${s.name} : ${format(s.data[i] ?? 0)}`), `Total : ${format(totaux[i])}`].join("\n")}
            className="flex min-w-0 flex-1 cursor-default flex-col-reverse overflow-hidden rounded-t-[4px] transition-opacity hover:opacity-80"
            style={{ height: `${(totaux[i] / max) * 100}%` }}
          >
            {series.map((s) =>
              (s.data[i] ?? 0) > 0 ? (
                <div key={s.name} style={{ height: `${((s.data[i] ?? 0) / (totaux[i] || 1)) * 100}%`, background: s.color }} />
              ) : null
            )}
          </div>
        ))}
      </div>
      <Axe labels={labels} />
    </div>
  );
}
