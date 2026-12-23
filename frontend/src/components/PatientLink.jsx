import { Link } from "react-router-dom";

export default function PatientLink({ row }) {
  return (
    <>
      <Link className="text-link" to={`/patients/${row.patient_id}`}>{row.patient_name}</Link>
      <div className="text-xs text-muted tabular-nums">No. {row.patient_number}</div>
    </>
  );
}
