import { useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { DataTable } from "./DataTable";

/* Colour-blind checked series order, with its own dark-mode steps. One series uses the brand colour. */
const PALETTE =
  "[--s1:#257de0] [--s2:#f47230] [--s3:#00b894] [--s4:#f2a600] [--s5:#ee7fac] [--s6:#008a17] " +
  "dark:[--s1:#338ced] dark:[--s2:#e76624] dark:[--s3:#00a888] dark:[--s4:#d28e05] dark:[--s5:#e24d8b] dark:[--s6:#0aac23]";
const colour = (i) => `var(--s${(i % 6) + 1})`;

const axis = { tick: { fontSize: 11, fill: "var(--muted-foreground)" }, tickLine: false };
const tooltip = (
  <Tooltip
    contentStyle={{
      background: "var(--popover)",
      border: "1px solid var(--border)",
      borderRadius: 8,
      fontSize: 12,
    }}
    labelStyle={{ color: "var(--popover-foreground)" }}
    itemStyle={{ color: "var(--popover-foreground)" }}
    cursor={{ fill: "var(--muted)", opacity: 0.5 }}
  />
);
const legendText = (value) => <span className="text-muted-foreground text-xs">{value}</span>;

/** Pie slices beyond the palette are folded into "Other". */
export function pieSlices(labels, values) {
  const slices = labels
    .map((name, i) => ({ name, value: values[i] }))
    .sort((a, b) => b.value - a.value);
  if (slices.length <= 6) return slices;
  const other = slices.slice(5).reduce((sum, s) => sum + s.value, 0);
  return [...slices.slice(0, 5), { name: "Other", value: other }];
}

/** Whole-number data gets whole-number ticks, and no empty room above a very small maximum. */
function countTicks(series) {
  const values = series.flatMap((s) => s.values);
  if (!values.every(Number.isInteger)) return {};
  const max = Math.max(...values);
  return { allowDecimals: false, tickCount: max > 0 && max < 4 ? max + 1 : 5 };
}

function plot({ type, labels, series }) {
  const single = series.length === 1;
  const fill = (i) => (single ? "var(--chart-1)" : colour(i));
  if (type === "pie") {
    const slices = pieSlices(labels, series[0].values);
    return (
      <PieChart>
        {tooltip}
        <Pie
          data={slices}
          dataKey="value"
          nameKey="name"
          innerRadius="45%"
          outerRadius="80%"
          stroke="var(--card)"
          strokeWidth={2}
          isAnimationActive={false}
        >
          {slices.map((s, i) => (
            <Cell key={s.name} fill={colour(i)} />
          ))}
        </Pie>
        <Legend formatter={legendText} />
      </PieChart>
    );
  }
  const data = labels.map((label, i) => ({
    label,
    ...Object.fromEntries(series.map((s) => [s.name, s.values[i]])),
  }));
  const Chart = type === "line" ? LineChart : type === "area" ? AreaChart : BarChart;
  return (
    <Chart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barGap={2}>
      <CartesianGrid stroke="var(--border)" vertical={false} />
      <XAxis dataKey="label" {...axis} />
      <YAxis {...axis} axisLine={false} {...countTicks(series)} />
      {tooltip}
      {!single && <Legend formatter={legendText} />}
      {series.map((s, i) =>
        type === "line" ? (
          <Line
            key={s.name}
            dataKey={s.name}
            stroke={fill(i)}
            strokeWidth={2}
            dot={{ r: 4 }}
            isAnimationActive={false}
          />
        ) : type === "area" ? (
          <Area
            key={s.name}
            dataKey={s.name}
            stroke={fill(i)}
            strokeWidth={2}
            fill={fill(i)}
            fillOpacity={0.15}
            isAnimationActive={false}
          />
        ) : (
          <Bar
            key={s.name}
            dataKey={s.name}
            fill={fill(i)}
            radius={[4, 4, 0, 0]}
            maxBarSize={36}
            isAnimationActive={false}
          />
        ),
      )}
    </Chart>
  );
}

export function AgentChart({ chart }) {
  const [table, setTable] = useState(false);
  const headers = ["", ...chart.series.map((s) => s.name)];
  const rows = chart.labels.map((label, i) => [
    label,
    ...chart.series.map((s) => String(s.values[i])),
  ]);
  return (
    <figure className={`bg-card my-2 rounded-lg border p-3 ${PALETTE}`}>
      <figcaption className="mb-2 flex items-start justify-between gap-2 text-xs font-semibold">
        {chart.title}
        <button
          type="button"
          onClick={() => setTable((v) => !v)}
          className="text-muted-foreground hover:text-foreground shrink-0 font-normal"
        >
          {table ? "Show chart" : "Show table"}
        </button>
      </figcaption>
      {table ? (
        <DataTable headers={headers} rows={rows} />
      ) : (
        <div
          className="h-56"
          role="img"
          aria-label={`${chart.title}. Use "Show table" for the figures.`}
        >
          <ResponsiveContainer width="100%" height="100%">
            {plot(chart)}
          </ResponsiveContainer>
        </div>
      )}
    </figure>
  );
}

export function StatCards({ stats }) {
  return (
    <dl className="my-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
      {stats.map((s, i) => (
        <div key={i} className="bg-card border-t-primary rounded-lg border border-t-2 p-2.5">
          <dt className="text-muted-foreground text-[11px]">{s.label}</dt>
          <dd className="text-xl font-semibold">{s.value}</dd>
          {s.note && <dd className="text-muted-foreground text-[11px]">{s.note}</dd>}
        </div>
      ))}
    </dl>
  );
}
