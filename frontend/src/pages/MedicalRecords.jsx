import { useState } from "react";

import { Findings, Vitals } from "../components/ClinicalDetails.jsx";
import DataTable from "../components/DataTable.jsx";
import MedicalRecordForm from "../components/forms/MedicalRecordForm.jsx";
import { ConfirmDelete } from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import PatientLink from "../components/PatientLink.jsx";
import RowActions from "../components/RowActions.jsx";
import SearchBar from "../components/SearchBar.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import useList from "../hooks/useList.js";
import api from "../services/api.js";
import { formatDate } from "../utils/format.js";

export default function MedicalRecords() {
  const { user, isAdmin } = useAuth();
  const list = useList("/medical-records");
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const columns = [
    { header: "Visit", cell: (row) => <>{formatDate(row.visit_date)}<div className="text-xs text-muted">{row.doctor_name}</div></>, className: "whitespace-nowrap" },
    { header: "Patient", cell: (row) => <PatientLink row={row} />, className: "whitespace-nowrap" },
    { header: "Diagnosis", cell: (row) => <><span className="font-medium">{row.diagnosis}</span><div className="text-muted">{row.symptoms.join(", ")}</div></>, className: "min-w-48" },
    { header: "Notes and findings", cell: (row) => <>{row.doctor_notes}<Findings findings={row.additional_findings} /></>, className: "min-w-64" },
    { header: "Vitals", cell: (row) => <Vitals vitals={row.vitals} />, className: "min-w-56" },
    {
      header: "",
      cell: (row) => (
        <RowActions label={row.diagnosis}
          onEdit={(isAdmin || row.doctor_id === user.doctor_id) && (() => setEditing(row))}
          onDelete={isAdmin && (() => setDeleting(row))} />
      ),
    },
  ];

  const saved = () => {
    setEditing(null);
    setDeleting(null);
    list.reload();
  };

  return (
    <>
      <PageHeader title="Medical records" description="Diagnoses, symptoms, notes and vitals from each visit"
        action="New record" onAction={() => setEditing("new")} />
      <SearchBar value={list.search} onChange={list.setSearch} placeholder="Search patient, diagnosis or symptom" />
      <DataTable columns={columns} list={list} rowKey={(row) => row.id} empty="No medical records yet." />

      {editing && <MedicalRecordForm record={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDelete title="Delete medical record" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/medical-records/${deleting.id}`);
            saved();
          }}>
          Delete the record &ldquo;{deleting.diagnosis}&rdquo; of {deleting.patient_name}? This cannot be undone.
        </ConfirmDelete>
      )}
    </>
  );
}
