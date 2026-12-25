"use client";

interface BurndownPoint {
  date: string;
  ideal: number;
  remaining: number;
}

/** Minimal SVG burndown: dashed ideal line, solid actual remaining line. */
export function BurndownChart({ data }: { data: BurndownPoint[] }) {
  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
        No sprint dates yet — start the sprint to see a burndown.
      </div>
    );
  }

  const width = 640;
  const height = 240;
  const padding = { top: 16, right: 16, bottom: 28, left: 36 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const max = Math.max(1, ...data.map((d) => Math.max(d.ideal, d.remaining)));
  const n = data.length;

  const x = (index: number) => padding.left + (n === 1 ? innerW / 2 : (index / (n - 1)) * innerW);
  const y = (value: number) => padding.top + innerH - (value / max) * innerH;

  const line = (key: "ideal" | "remaining") =>
    data.map((point, index) => `${x(index)},${y(point[key])}`).join(" ");

  const area = `${padding.left},${padding.top + innerH} ${line("remaining")} ${
    padding.left + innerW
  },${padding.top + innerH}`;

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-60 w-full min-w-[420px]">
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
          <g key={ratio}>
            <line
              x1={padding.left}
              x2={padding.left + innerW}
              y1={padding.top + innerH * ratio}
              y2={padding.top + innerH * ratio}
              stroke="#e2e8f0"
              strokeWidth={1}
            />
            <text
              x={padding.left - 8}
              y={padding.top + innerH * ratio + 4}
              textAnchor="end"
              className="fill-slate-400"
              fontSize={9}
            >
              {Math.round(max * (1 - ratio))}
            </text>
          </g>
        ))}

        <polygon points={area} fill="#6366f1" opacity={0.08} />
        <polyline
          points={line("ideal")}
          fill="none"
          stroke="#94a3b8"
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />
        <polyline points={line("remaining")} fill="none" stroke="#4f46e5" strokeWidth={2.5} />

        {n <= 16 &&
          data.map((point, index) => (
            <circle key={point.date} cx={x(index)} cy={y(point.remaining)} r={2.5} fill="#4f46e5" />
          ))}

        <text x={padding.left} y={height - 8} fontSize={9} className="fill-slate-400">
          {data[0].date}
        </text>
        <text x={padding.left + innerW} y={height - 8} fontSize={9} textAnchor="end" className="fill-slate-400">
          {data[data.length - 1].date}
        </text>
      </svg>

      <div className="mt-1 flex items-center gap-4 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-5 bg-indigo-600" /> Remaining
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-5 border-t border-dashed border-slate-400" /> Ideal
        </span>
      </div>
    </div>
  );
}

interface VelocityItem {
  id: string;
  name: string;
  completedPoints: number;
  plannedPoints: number;
  status: string;
}

export function VelocityChart({ data }: { data: VelocityItem[] }) {
  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
        Complete a sprint to build velocity history.
      </div>
    );
  }

  const max = Math.max(1, ...data.map((d) => Math.max(d.completedPoints, d.plannedPoints)));

  return (
    <div className="flex h-48 items-end gap-4 overflow-x-auto pt-2">
      {data.map((item) => (
        <div key={item.id} className="flex min-w-[56px] flex-1 flex-col items-center gap-2">
          <div className="flex h-36 w-full items-end justify-center gap-1">
            <div
              className="w-4 rounded-t bg-slate-200"
              style={{ height: `${Math.max(2, (item.plannedPoints / max) * 100)}%` }}
              title={`Planned: ${item.plannedPoints} pts`}
            />
            <div
              className="w-4 rounded-t bg-indigo-500"
              style={{ height: `${Math.max(2, (item.completedPoints / max) * 100)}%` }}
              title={`Completed: ${item.completedPoints} pts`}
            />
          </div>
          <span className="w-full truncate text-center text-[10px] font-medium text-slate-600" title={item.name}>
            {item.name}
          </span>
          <span className="text-[10px] font-bold text-indigo-700">{item.completedPoints}</span>
        </div>
      ))}
    </div>
  );
}

export function Sparkline({ values }: { values: number[] }) {
  if (values.length === 0) return null;
  const max = Math.max(1, ...values);
  const step = 100 / Math.max(1, values.length - 1);

  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-8 w-full">
      <polyline
        points={values.map((v, i) => `${i * step},${32 - (v / max) * 30}`).join(" ")}
        fill="none"
        stroke="#4f46e5"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
