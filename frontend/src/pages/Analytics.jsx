import { useState } from "react";

import DataTable from "../components/DataTable.jsx";
import PageHeader from "../components/PageHeader.jsx";
import useFetch from "../hooks/useFetch.js";
import { formatMoney, formatMonth, humanize } from "../utils/format.js";

export default function Analytics() {
  const { data, error } = useFetch("/analytics");
  if (error) return <p role="alert" className="text-bad">{error}</p>;

  return (
    <>
      <PageHeader title="Analytics" description="Calculated from the live databases. Open a query to see how each result is made." />
      {!data ? (
        <p className="text-muted">Loading...</p>
      ) : (
        <div className="space-y-8">
          <Group title="From both databases together">
            <Report report={data.doctor_workload}><Workload rows={data.doctor_workload.rows} /></Report>
            <Report report={data.diagnoses_by_age}><DiagnosesByAge rows={data.diagnoses_by_age.rows} /></Report>
          </Group>
          <Group title="From PostgreSQL">
            <Report report={data.revenue_by_month}><MonthChart rows={data.revenue_by_month.rows} /></Report>
            <Report report={data.patients_by_age_group}><Bars rows={data.patients_by_age_group.rows} /></Report>
            <Report report={data.patients_by_gender}><Bars rows={data.patients_by_gender.rows} /></Report>
            <Report report={data.appointments_by_department}><Bars rows={data.appointments_by_department.rows} /></Report>
            <Report report={data.average_fee_by_department}><Bars rows={data.average_fee_by_department.rows} format={formatMoney} /></Report>
            <Report report={data.appointments_by_status}><Bars rows={data.appointments_by_status.rows} label={humanize} /></Report>
          </Group>
          <Group title="From MongoDB">
            <Report report={data.top_diagnoses}><Bars rows={data.top_diagnoses.rows} /></Report>
            <Report report={data.top_medicines}><Bars rows={data.top_medicines.rows} /></Report>
          </Group>
        </div>
      )}
    </>
  );
}

function Group({ title, children }) {
  return (
    <section>
      <h2 className="mb-3 border-b border-line pb-1.5 text-base font-semibold">{title}</h2>
      <div className="grid items-start gap-5 xl:grid-cols-2">{children}</div>
    </section>
  );
}

function Report({ report, children }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="panel min-w-0 overflow-hidden">
      <header className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
        <h3 className="panel-title">{report.title}</h3>
        <button type="button" className="text-link whitespace-nowrap" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Hide query" : "Show query"}
        </button>
      </header>
      {open && (
        <pre className="mx-4 mb-3 max-h-80 overflow-auto rounded border border-line bg-page p-3 font-mono text-xs leading-relaxed">{report.query}</pre>
      )}
      <div className="px-4 pb-4">
        {report.rows.length > 0 ? children : <p className="py-6 text-center text-muted">No data yet.</p>}
      </div>
    </article>
  );
}

/** Horizontal bars. The value is written next to each bar. */
function Bars({ rows, format = String, label = String }) {
  const largest = Math.max(...rows.map((row) => row.total), 1);
  return (
    <ul className="space-y-1.5">
      {rows.map((row) => (
        <li key={row.label} className="grid grid-cols-[minmax(7rem,11rem)_1fr] items-center gap-3">
          <span className="truncate" title={label(row.label)}>{label(row.label)}</span>
          <span className="flex items-center gap-2">
            <span className="h-4 rounded-r-[4px] bg-link" style={{ width: `${(row.total / largest) * 78}%` }} />
            <span className="tabular-nums">{format(row.total)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function MonthChart({ rows }) {
  const largest = Math.max(...rows.map((row) => row.total), 1);
  return (
    <ul className="flex h-52 items-end">
      {rows.map((row) => (
        <li key={row.label} className="flex h-full flex-1 flex-col items-center justify-end">
          <span className="mb-1 text-xs tabular-nums">{formatMoney(row.total)}</span>
          <span className="w-full max-w-12 rounded-t-[4px] bg-link" style={{ height: `${(row.total / largest) * 72}%` }} />
          <span className="w-full border-t border-line py-1.5 text-center text-xs text-muted">{formatMonth(row.label)}</span>
        </li>
      ))}
    </ul>
  );
}

function Workload({ rows }) {
  return (
    <DataTable rows={rows} rowKey={(row) => row.doctor_id}
      columns={[
        { header: "Doctor", cell: (row) => <>{row.doctor_name}<div className="text-xs text-muted">{row.specialization}</div></> },
        { header: "Appointments", align: "right", cell: (row) => row.appointments },
        { header: "Completed", align: "right", cell: (row) => row.completed },
        { header: "Records", align: "right", cell: (row) => row.medical_records },
        { header: "Prescriptions", align: "right", cell: (row) => row.prescriptions },
      ]} />
  );
}

function DiagnosesByAge({ rows }) {
  const groups = Object.keys(rows[0].groups);
  return (
    <DataTable rows={rows} rowKey={(row) => row.diagnosis}
      columns={[
        { header: "Diagnosis", cell: (row) => row.diagnosis },
        ...groups.map((group) => ({
          header: group, align: "right",
          cell: (row) => row.groups[group] || <span className="text-muted">0</span>,
        })),
        { header: "Patients", align: "right", cell: (row) => <span className="font-semibold">{row.total}</span> },
      ]} />
  );
}
