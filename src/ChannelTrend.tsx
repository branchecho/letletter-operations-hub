import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
export default function ChannelTrend({
  points,
  selectedKey,
}: {
  points: { date: string; value: number | null }[];
  selectedKey: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart
        data={points}
        margin={{ top: 10, right: 20, left: 0, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 4" vertical={false} />
        <XAxis
          dataKey="date"
          tickFormatter={(v: string) => v.slice(5)}
          minTickGap={24}
        />
        <YAxis width={56} allowDecimals={false} domain={[0, "auto"]} />
        <Tooltip />
        <Line
          type="linear"
          name={selectedKey}
          dataKey="value"
          stroke="#7836B4"
          strokeWidth={2}
          connectNulls={false}
          isAnimationActive={false}
          dot={{ r: 3 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
