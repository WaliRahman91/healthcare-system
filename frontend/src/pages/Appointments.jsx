import { useState } from "react";

import DataTable from "../components/DataTable.jsx";
import { FilterSelect } from "../components/FormFields.jsx";
import AppointmentForm, { APPOINTMENT_STATUSES } from "../components/forms/AppointmentForm.jsx";
import { ConfirmDelete } from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import PatientLink from "../components/PatientLink.jsx";
import RowActions from "../components/RowActions.jsx";
import SearchBar from "../components/SearchBar.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import useFetch from "../hooks/useFetch.js";
import useList from "../hooks/useList.js";
import api, { errorMessage } from "../services/api.js";
import { formatDateTime } from "../utils/format.js";

/** The start of a chosen day, or of the day after it, in local time. */
const dayStart = (day, daysLater = 0) => {
  if (!day) return "";
  const date = new Date(`${day}T00:00`);
  date.setDate(date.getDate() + daysLater);
  return date.toISOString();
};

export default function Appointments() {
  const { isAdmin } = useAuth();
  const [days, setDays] = useState({ from: "", to: "" });
  const list = useList("/appointments", { status: "", doctor_id: "", date_from: "", date_to: "" });
  const doctors = useFetch(isAdmin ? "/doctors" : null, { limit: 500 });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState(null);

  const changeStatus = async (appointment, status) => {
    setError(null);
    try {
      await api.patch(`/appointments/${appointment.appointment_id}/status`, { status });
    } catch (problem) {
      setError(errorMessage(problem));
    }
    list.reload();
  };

  const changeDay = (name, value) => {
    setDays({ ...days, [name]: value });
    if (name === "from") list.setFilter("date_from", dayStart(value));
    else list.setFilter("date_to", dayStart(value, 1)); // include the whole last day
  };

  const columns = [
    { header: "Time", cell: (row) => <>{formatDateTime(row.scheduled_at)}<div className="text-xs text-muted">{row.duration_minutes} minutes</div></>, className: "whitespace-nowrap" },
    { header: "Patient", cell: (row) => <PatientLink row={row} /> },
    ...(isAdmin
      ? [{ header: "Doctor", cell: (row) => <>{row.doctor_name}<div className="text-xs text-muted">{row.department_name}</div></> }]
      : []),
    { header: "Reason", cell: (row) => row.reason },
    {
      header: "Status",
      cell: (row) => (
        <select aria-label={`Status of ${row.patient_name}`} className="input h-8 w-32" value={row.status}
          onChange={(event) => changeStatus(row, event.target.value)}>
          {APPOINTMENT_STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      ),
    },
    { header: "", cell: (row) => <RowActions label={`appointment of ${row.patient_name}`} onEdit={() => setEditing(row)} onDelete={() => setDeleting(row)} /> },
  ];

  const saved = () => {
    setEditing(null);
    setDeleting(null);
    list.reload();
  };

  return (
    <>
      <PageHeader title="Appointments" description={isAdmin ? "All doctors" : "Your own schedule"}
        action="New appointment" onAction={() => setEditing("new")} />
      <SearchBar value={list.search} onChange={list.setSearch} placeholder="Search patient">
        <FilterSelect label="Status" allLabel="All statuses" options={APPOINTMENT_STATUSES} value={list.filters.status}
          onChange={(event) => list.setFilter("status", event.target.value)} />
        {isAdmin && (
          <FilterSelect label="Doctor" allLabel="All doctors" value={list.filters.doctor_id}
            options={(doctors.data?.items ?? []).map((row) => ({ value: row.doctor_id, label: row.full_name }))}
            onChange={(event) => list.setFilter("doctor_id", event.target.value)} />
        )}
        <label className="flex items-center gap-1.5 text-muted">
          From
          <input type="date" className="input w-auto" value={days.from} max={days.to} onChange={(event) => changeDay("from", event.target.value)} />
        </label>
        <label className="flex items-center gap-1.5 text-muted">
          to
          <input type="date" className="input w-auto" value={days.to} min={days.from} onChange={(event) => changeDay("to", event.target.value)} />
        </label>
      </SearchBar>
      {error && <p role="alert" className="mb-3 text-bad">{error}</p>}
      <DataTable columns={columns} list={list} rowKey={(row) => row.appointment_id} empty="No appointments yet." />

      {editing && <AppointmentForm appointment={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDelete title="Delete appointment" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/appointments/${deleting.appointment_id}`);
            saved();
          }}>
          Delete the appointment of {deleting.patient_name} on {formatDateTime(deleting.scheduled_at)}? To keep it in
          the history, change its status to Cancelled instead.
        </ConfirmDelete>
      )}
    </>
  );
}
