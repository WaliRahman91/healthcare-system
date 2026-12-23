import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Findings, LabResults, MedicineList, Vitals } from "../components/ClinicalDetails.jsx";
import DataTable from "../components/DataTable.jsx";
import ActivityNoteForm from "../components/forms/ActivityNoteForm.jsx";
import AppointmentForm from "../components/forms/AppointmentForm.jsx";
import LabReportForm from "../components/forms/LabReportForm.jsx";
import MedicalRecordForm from "../components/forms/MedicalRecordForm.jsx";
import PatientForm from "../components/forms/PatientForm.jsx";
import PrescriptionForm from "../components/forms/PrescriptionForm.jsx";
import { ConfirmDelete } from "../components/Modal.jsx";
import RowActions from "../components/RowActions.jsx";
import Status from "../components/Status.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import useFetch from "../hooks/useFetch.js";
import api from "../services/api.js";
import { calculateAge, formatDate, formatDateTime, formatMoney } from "../utils/format.js";

const FORMS = {
  patient: PatientForm,
  record: MedicalRecordForm,
  prescription: PrescriptionForm,
  lab: LabReportForm,
  appointment: AppointmentForm,
  note: ActivityNoteForm,
};

/** Everything about one patient, loaded with one request from both databases. */
export default function PatientProfile() {
  const { patientId } = useParams();
  const { isAdmin } = useAuth();
  const { data, loading, error, reload } = useFetch(`/patients/${patientId}/full-profile`);
  const [tab, setTab] = useState("records");
  const [form, setForm] = useState(null);

  const back = (
    <Link to="/patients" className="text-link mb-3 inline-flex items-center gap-1">
      <ArrowLeft size={15} aria-hidden="true" /> All patients
    </Link>
  );
  if (error) return <>{back}<p role="alert" className="text-bad">{error}</p></>;
  if (!data || data.patient.patient_id !== patientId) return <>{back}<p className="text-muted">{loading && "Loading..."}</p></>;

  const { patient, billing } = data;
  const tabs = [
    { id: "records", label: "Medical history", count: data.medical_records.length, source: "MongoDB, medical_records", add: "New record", form: "record", content: <Records rows={data.medical_records} /> },
    { id: "prescriptions", label: "Prescriptions", count: data.prescriptions.length, source: "MongoDB, prescriptions", add: "New prescription", form: "prescription", content: <Prescriptions rows={data.prescriptions} /> },
    { id: "labs", label: "Laboratory", count: data.lab_reports.length, source: "MongoDB, lab_reports", add: isAdmin && "New report", form: "lab", content: <Labs rows={data.lab_reports} /> },
    { id: "appointments", label: "Appointments", count: data.appointments.length, source: "PostgreSQL, appointments", add: "New appointment", form: "appointment", content: <Appointments rows={data.appointments} /> },
    billing && { id: "billing", label: "Billing", count: billing.invoices.length, source: "PostgreSQL, invoices and payments", content: <Billing billing={billing} /> },
    { id: "activity", label: "Activity", count: data.activity.length, source: "MongoDB, patient_activity", add: "New note", form: "note", content: <Activity rows={data.activity} onChanged={reload} /> },
  ].filter(Boolean);
  const active = tabs.find((item) => item.id === tab);
  const Form = form && FORMS[form];

  return (
    <>
      {back}
      <section className="panel mb-5 border-l-4 border-l-brand">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4">
          <div>
            <h1 className="text-xl font-semibold">{patient.full_name}</h1>
            <p className="text-muted">
              Patient no. {patient.patient_number}, {calculateAge(patient.date_of_birth)} years old, registered {formatDate(patient.created_at)}
            </p>
          </div>
          {isAdmin && (
            <button type="button" className="button" onClick={() => setForm("patient")}>
              <Pencil size={15} aria-hidden="true" /> Edit details
            </button>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 px-5 py-4 md:grid-cols-4">
          <Detail label="Date of birth">{formatDate(patient.date_of_birth)}</Detail>
          <Detail label="Gender">{patient.gender}</Detail>
          <Detail label="Blood group">{patient.blood_group ?? "Unknown"}</Detail>
          <Detail label="Phone">{patient.phone}</Detail>
          <Detail label="Email">{patient.email ?? "-"}</Detail>
          <Detail label="Address">{patient.address ?? "-"}</Detail>
          <Detail label="Emergency contact">
            {[patient.emergency_contact_name, patient.emergency_contact_phone].filter(Boolean).join(", ") || "-"}
          </Detail>
          {billing && <Detail label="Still to be paid">{formatMoney(billing.outstanding)}</Detail>}
        </dl>
        <Source>PostgreSQL, patients</Source>
      </section>

      <div role="tablist" aria-label="Patient information" className="flex overflow-x-auto border-b border-line">
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" id={`tab-${item.id}`} aria-controls="tab-panel" aria-selected={item.id === tab}
            className={`-mb-px border-b-2 px-3 py-2 whitespace-nowrap ${item.id === tab ? "border-brand font-semibold text-brand-dark" : "border-transparent text-muted hover:text-ink"}`}
            onClick={() => setTab(item.id)}>
            {item.label} <span className="font-normal text-muted tabular-nums">{item.count}</span>
          </button>
        ))}
      </div>
      <section role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`} className="pt-3">
        <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">Stored in {active.source}</span>
          {active.add && (
            <button type="button" className="button button-primary" onClick={() => setForm(active.form)}>
              <Plus size={16} aria-hidden="true" /> {active.add}
            </button>
          )}
        </div>
        {active.content}
      </section>

      {Form && (
        <Form {...(form === "patient" ? { patient } : { patientId })} onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            reload();
          }} />
      )}
    </>
  );
}

function Detail({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function Source({ children }) {
  return <p className="border-t border-line px-5 py-2 text-xs text-muted">Stored in {children}</p>;
}

function Empty({ children }) {
  return <p className="panel px-4 py-8 text-center text-muted">{children}</p>;
}

function Records({ rows }) {
  if (rows.length === 0) return <Empty>No visits recorded yet.</Empty>;
  return (
    <ol className="panel divide-y divide-line">
      {rows.map((record) => (
        <li key={record.id} className="grid gap-x-6 gap-y-2 px-5 py-4 md:grid-cols-[9rem_1fr]">
          <div>
            <div className="font-medium">{formatDate(record.visit_date)}</div>
            <div className="text-muted">{record.doctor_name}</div>
          </div>
          <div className="space-y-2">
            <div>
              <h3 className="text-[15px] font-semibold">{record.diagnosis}</h3>
              {record.symptoms.length > 0 && <p className="text-muted">Symptoms: {record.symptoms.join(", ")}</p>}
            </div>
            {record.doctor_notes && <p className="max-w-prose">{record.doctor_notes}</p>}
            <Vitals vitals={record.vitals} />
            <Findings findings={record.additional_findings} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Prescriptions({ rows }) {
  return (
    <DataTable rows={rows} rowKey={(row) => row.id} empty="No prescriptions yet."
      columns={[
        { header: "Issued", cell: (row) => formatDate(row.issued_at), className: "whitespace-nowrap" },
        { header: "Medicines", cell: (row) => <MedicineList medications={row.medications} /> },
        { header: "Notes", cell: (row) => row.notes ?? "-" },
        { header: "Doctor", cell: (row) => row.doctor_name },
        { header: "Status", cell: (row) => <Status value={row.status} /> },
      ]} />
  );
}

function Labs({ rows }) {
  return (
    <DataTable rows={rows} rowKey={(row) => row.id} empty="No laboratory reports yet."
      columns={[
        { header: "Ordered", cell: (row) => formatDate(row.ordered_at), className: "whitespace-nowrap" },
        { header: "Test", cell: (row) => <><span className="font-medium">{row.test_name}</span><div className="text-xs text-muted">{row.category}</div></> },
        { header: "Results", cell: (row) => <><LabResults results={row.results} />{row.remarks && <div className="mt-1 text-muted">{row.remarks}</div>}</> },
        { header: "Status", cell: (row) => <Status value={row.status} /> },
      ]} />
  );
}

function Appointments({ rows }) {
  return (
    <DataTable rows={rows} rowKey={(row) => row.appointment_id} empty="No appointments yet."
      columns={[
        { header: "Time", cell: (row) => formatDateTime(row.scheduled_at), className: "whitespace-nowrap" },
        { header: "Doctor", cell: (row) => <>{row.doctor_name}<div className="text-xs text-muted">{row.department_name}</div></> },
        { header: "Reason", cell: (row) => row.reason },
        { header: "Status", cell: (row) => <Status value={row.status} /> },
      ]} />
  );
}

function Billing({ billing }) {
  return (
    <>
      <p className="mb-3">
        Invoiced {formatMoney(billing.total_invoiced)}, paid {formatMoney(billing.total_paid)},{" "}
        <span className="font-semibold">still to be paid {formatMoney(billing.outstanding)}</span>
      </p>
      <DataTable rows={billing.invoices} rowKey={(row) => row.invoice_id} empty="No invoices yet."
        columns={[
          { header: "Invoice", cell: (row) => row.invoice_number, className: "tabular-nums" },
          { header: "For", cell: (row) => row.description },
          { header: "Issued", cell: (row) => formatDate(row.issued_on) },
          { header: "Amount", align: "right", cell: (row) => formatMoney(row.amount) },
          { header: "Open", align: "right", cell: (row) => formatMoney(row.balance) },
          { header: "Status", cell: (row) => <Status value={row.payment_status} /> },
        ]} />
    </>
  );
}

/** Users can change their own notes. Entries written by the system stay as they are. */
function Activity({ rows, onChanged }) {
  const { user, isAdmin } = useAuth();
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const saved = () => {
    setEditing(null);
    setDeleting(null);
    onChanged();
  };

  return (
    <>
      <DataTable rows={rows} rowKey={(row) => row.id} empty="No activity yet."
        columns={[
          { header: "Time", cell: (row) => formatDateTime(row.created_at), className: "whitespace-nowrap" },
          { header: "What happened", cell: (row) => <>{row.activity_type === "NOTE" && <span className="text-muted">Note: </span>}{row.description}</> },
          { header: "By", cell: (row) => row.actor?.name ?? "-" },
          {
            header: "",
            cell: (row) =>
              row.activity_type === "NOTE" && (isAdmin || row.actor.staff_id === user.staff_id) && (
                <RowActions label="note" onEdit={() => setEditing(row)} onDelete={() => setDeleting(row)} />
              ),
          },
        ]} />
      {editing && <ActivityNoteForm note={editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDelete title="Delete note" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/patient-activity/${deleting.id}`);
            saved();
          }}>
          Delete this note? This cannot be undone.
        </ConfirmDelete>
      )}
    </>
  );
}
