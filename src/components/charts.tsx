"use client";

/** Single-series bar charts: one hue, thin marks, hover tooltip, and a table view. */
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

interface Props {
  data: Record<string, string | number>[];
  valueKey: string;
  valueName: string;
  title: string;
  /** Horizontal bars suit category names. */
  horizontal?: boolean;
}

const tick = { fill: "var(--muted)", fontSize: 11 };

export function Bars({ data, valueKey, valueName, title, horizontal }: Props) {
  const empty = data.every((d) => !d[valueKey]);
  if (empty) return <p className="grid h-56 place-items-center text-center text-muted">No data yet.</p>;
  return (
    <figure>
      <div role="img" aria-label={title} style={{ height: horizontal ? Math.max(160, data.length * 40 + 24) : 224 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: 16, right: horizontal ? 36 : 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--grid)" horizontal={!horizontal} vertical={!!horizontal} />
            {horizontal ? (
              <>
                <XAxis type="number" allowDecimals={false} hide />
                <YAxis type="category" dataKey="label" width={128} tick={tick} axisLine={false} tickLine={false} />
              </>
            ) : (
              <>
                <XAxis dataKey="label" tick={tick} axisLine={{ stroke: "var(--line)" }} tickLine={false} minTickGap={8} />
                <YAxis allowDecimals={false} tick={tick} axisLine={false} tickLine={false} width={32} />
              </>
            )}
            <Tooltip
              cursor={{ fill: "var(--surface-2)" }}
              contentStyle={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: "var(--fg)" }}
              itemStyle={{ color: "var(--muted)" }}
            />
            <Bar dataKey={valueKey} name={valueName} fill="var(--series)" maxBarSize={24} radius={horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]} isAnimationActive={false}>
              {horizontal && <LabelList dataKey={valueKey} position="right" fill="var(--fg)" fontSize={11} />}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2 text-xs">
        <summary className="text-muted">View as table</summary>
        <table className="mt-2 w-full">
          <caption className="sr-only">{title}</caption>
          <thead><tr className="text-left text-muted"><th className="py-1 font-medium">Group</th><th className="text-right font-medium">{valueName}</th></tr></thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-t"><td className="py-1">{d.label}</td><td className="text-right tabular-nums">{d[valueKey]}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
