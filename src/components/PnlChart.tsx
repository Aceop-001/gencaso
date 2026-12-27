"use client";

import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtMoney } from "@/lib/format";

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function PnlChart({ data }: { data: Array<{ date: string; net: number; cumulative: number }> }) {
  if (data.length < 2) return <div className="flex h-64 items-center text-[15px] text-ink-2">Not enough activity in this tax year to draw a chart.</div>;
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="pnlFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1f3bf0" stopOpacity={0.22} />
              <stop offset="100%" stopColor="#1f3bf0" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(22,40,160,.1)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={day} tick={{ fill: "#59639b", fontSize: 13 }} tickLine={false} axisLine={false} minTickGap={48} />
          <YAxis tick={{ fill: "#59639b", fontSize: 13 }} tickLine={false} axisLine={false} width={72} tickFormatter={(v: number) => fmtMoney(v, "USD", "en-US", 0)} />
          <ReferenceLine y={0} stroke="rgba(22,40,160,.42)" />
          <Tooltip
            contentStyle={{ background: "#0a1148", border: "none", borderRadius: 12, fontSize: 14, color: "#fff" }}
            labelStyle={{ color: "#c9d6ff" }}
            itemStyle={{ color: "#fff" }}
            labelFormatter={(d: string) => day(d)}
            formatter={(v: number) => [fmtMoney(v), "Running total"]}
          />
          <Area type="monotone" dataKey="cumulative" stroke="#1f3bf0" strokeWidth={2.25} fill="url(#pnlFill)" isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
