/** One figure inside the summary strip of the dashboard. */
export default function StatCard({ label, value, note }) {
  return (
    <div className="bg-surface px-4 py-3">
      <div className="text-muted">{label}</div>
      <div className="mt-0.5 text-2xl font-semibold">{value}</div>
      {note && <div className="text-xs text-muted">{note}</div>}
    </div>
  );
}
