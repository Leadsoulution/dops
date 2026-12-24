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
  const W = 600;
  const H = height;
  const valeurs = series.flatMap((s) => s.data.filter((v): v is number => v !== null));
  const max = Math.max(0, ...valeurs);
  const min = Math.min(0, ...valeurs);
  const etendue = max - min || 1;
  const n = labels.length;
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - ((v - min) / etendue) * H;

  const chemin = (data: (number | null)[]) => {
    let d = "";
    let ouvert = false;
    data.forEach((v, i) => {
      if (v === null) {
        ouvert = false;
        return;
      }
      d += `${ouvert ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)} `;
      ouvert = true;
    });
    return d;
  };

  return (
    <div>
      <Legende series={series} />
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[200px] w-full overflow-visible">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={0} x2={W} y1={H * (1 - f)} y2={H * (1 - f)} stroke="#f3f4f6" strokeWidth={1} />
        ))}
        {min < 0 && <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#d1d5db" strokeDasharray="4 4" strokeWidth={1} />}
        {series.map((s) => (
          <path
            key={s.name}
            d={chemin(s.data)}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {series.map((s) =>
          s.data.map((v, i) =>
            v === null || n > 45 ? null : (
              <circle key={`${s.name}-${i}`} cx={x(i)} cy={y(v)} r={2.5} fill={s.color} vectorEffect="non-scaling-stroke" />
            )
          )
        )}
        {labels.map((l, i) => (
          <rect
            key={i}
            x={n <= 1 ? 0 : x(i) - W / (n - 1) / 2}
            y={0}
            width={n <= 1 ? W : W / (n - 1)}
            height={H}
            fill="transparent"
          >
            <title>
              {[l, ...series.map((s) => `${s.name} : ${s.data[i] === null ? "—" : format(s.data[i] as number)}`)].join("\n")}
            </title>
          </rect>
        ))}
      </svg>
      <Axe labels={labels} />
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
            className="flex min-w-0 flex-1 flex-col-reverse overflow-hidden rounded-t-[3px]"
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
