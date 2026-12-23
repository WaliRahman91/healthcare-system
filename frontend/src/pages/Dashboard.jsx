import { useMemo } from "react";
import { Link } from "react-router-dom";

import DataTable from "../components/DataTable.jsx";
import PageHeader from "../components/PageHeader.jsx";
import PatientLink from "../components/PatientLink.jsx";
import StatCard from "../components/StatCard.jsx";
import Status from "../components/Status.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import useFetch from "../hooks/useFetch.js";
import { formatDateTime, formatMoney } from "../utils/format.js";

export default function Dashboard() {
  const { isAdmin } = useAuth();
  const now = useMemo(() => new Date().toISOString(), []);
  const counts = useFetch("/analytics/dashboard");
  const recent = useFetch("/appointments", { date_to: now, limit: 8 });
  const upcoming = useFetch("/appointments", { date_from: now, status: "SCHEDULED", order: "asc", limit: 6 });

  const data = counts.data;
  const columns = [
    { header: "Patient", cell: (row) => <PatientLink row={row} />, className: "whitespace-nowrap" },
    { header: "Time", cell: (row) => formatDateTime(row.scheduled_at), className: "whitespace-nowrap" },
    ...(isAdmin
      ? [{ header: "Doctor", cell: (row) => <>{row.doctor_name}<div className="text-xs text-muted">{row.department_name}</div></>, className: "whitespace-nowrap" }]
      : []),
    { header: "Reason", cell: (row) => row.reason },
  ];

  return (
    <>
      <PageHeader title="Dashboard" description={isAdmin ? "Totals for the whole hospital" : "Your own patients and appointments"} />
      {counts.error && <p role="alert" className="mb-4 text-bad">{counts.error}</p>}
      {data && (
        <div className={`mb-6 grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-3 ${isAdmin ? "xl:grid-cols-6" : ""}`}>
          <StatCard label={isAdmin ? "Patients" : "My patients"} value={data.patients} />
          {isAdmin && <StatCard label="Doctors" value={data.doctors} />}
          <StatCard label="Appointments" value={data.appointments} />
          <StatCard label="Completed" value={data.completed_appointments}
            note={data.appointments > 0 && `${Math.round((100 * data.completed_appointments) / data.appointments)}% of appointments`} />
          {data.revenue && (
            <>
              <StatCard label="Payments received" value={formatMoney(data.revenue.collected)}
                note={`${formatMoney(data.revenue.collected_this_month)} this month`} />
              <StatCard label="Still to be paid" value={formatMoney(data.revenue.outstanding)} />
            </>
          )}
        </div>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[3fr_2fr]">
        <section className="min-w-0">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="panel-title">Recent appointments</h2>
            <Link to="/appointments" className="text-link">All appointments</Link>
          </div>
          <DataTable list={asList(recent)} rowKey={(row) => row.appointment_id}
            columns={[...columns, { header: "Status", cell: (row) => <Status value={row.status} /> }]}
            empty="No past appointments." />
        </section>
        <section className="min-w-0">
          <h2 className="panel-title mb-2">Coming up</h2>
          <DataTable list={asList(upcoming)} rowKey={(row) => row.appointment_id}
            columns={columns.filter((column) => column.header !== "Reason")}
            empty="No appointments are planned." />
        </section>
      </div>
    </>
  );
}

/** The dashboard shows a fixed number of rows, so its tables have no page buttons. */
const asList = ({ data, loading, error }) => ({ rows: data?.items ?? [], total: 0, loading, error });
