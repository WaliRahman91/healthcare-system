import { humanize } from "../utils/format.js";
import Status from "./Status.jsx";

const VITALS = [
  ["temperature", "Temperature", "°C"],
  ["blood_pressure", "Blood pressure", "mmHg"],
  ["heart_rate", "Pulse", "bpm"],
  ["weight_kg", "Weight", "kg"],
];

export function Vitals({ vitals }) {
  const present = VITALS.filter(([key]) => vitals?.[key] != null);
  if (present.length === 0) return <span className="text-muted">Not measured</span>;
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-1">
      {present.map(([key, label, unit]) => (
        <div key={key}>
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="font-medium tabular-nums">{vitals[key]} {unit}</dd>
        </div>
      ))}
    </dl>
  );
}

function showValue(value) {
  if (value === true) return "Yes";
  if (value === false) return "No";
  if (Array.isArray(value)) return value.map(showValue).join(", ");
  if (value && typeof value === "object") {
    return Object.entries(value).map(([key, inner]) => `${humanize(key)}: ${showValue(inner)}`).join("; ");
  }
  return String(value ?? "-");
}

/** Shows whatever fields a document has. No field name is fixed in the code. */
export function Findings({ findings }) {
  const entries = Object.entries(findings ?? {});
  if (entries.length === 0) return null;
  return (
    <dl className="space-y-0.5">
      {entries.map(([name, value]) => (
        <div key={name} className="flex flex-wrap gap-x-1.5">
          <dt className="text-muted">{humanize(name)}:</dt>
          <dd>{showValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function MedicineList({ medications }) {
  return (
    <ul className="space-y-1">
      {medications.map((medicine, index) => (
        <li key={index}>
          <span className="font-medium">{medicine.name}</span> {medicine.dosage}, {medicine.frequency.toLowerCase()}
          {medicine.duration_days && ` for ${medicine.duration_days} days`}
          {medicine.instructions && <div className="text-muted">{medicine.instructions}</div>}
        </li>
      ))}
    </ul>
  );
}

export function LabResults({ results }) {
  if (results.length === 0) return <span className="text-muted">Waiting for results</span>;
  return (
    <table className="w-full max-w-xl">
      <thead className="sr-only">
        <tr><th>Parameter</th><th>Value</th><th>Normal range</th><th>Flag</th></tr>
      </thead>
      <tbody>
        {results.map((result, index) => (
          <tr key={index}>
            <td className="py-0.5 pr-4">{result.parameter}</td>
            <td className={`py-0.5 pr-4 whitespace-nowrap tabular-nums ${result.flag === "NORMAL" ? "" : "font-semibold text-bad"}`}>
              {result.value} {result.unit}
            </td>
            <td className="py-0.5 pr-4 whitespace-nowrap text-muted tabular-nums">{result.reference_range}</td>
            <td className="w-24 py-0.5"><Status value={result.flag} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
