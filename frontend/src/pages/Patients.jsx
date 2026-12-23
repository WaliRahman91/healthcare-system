import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import DataTable from "../components/DataTable.jsx";
import PatientForm from "../components/forms/PatientForm.jsx";
import { ConfirmDelete } from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import RowActions from "../components/RowActions.jsx";
import SearchBar from "../components/SearchBar.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import useList from "../hooks/useList.js";
import api from "../services/api.js";
import { calculateAge, formatDate } from "../utils/format.js";

export default function Patients() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const list = useList("/patients");
  const [editing, setEditing] = useState(null); // a patient, or "new"
  const [deleting, setDeleting] = useState(null);

  const columns = [
    { header: "No.", cell: (row) => row.patient_number, className: "tabular-nums text-muted" },
    { header: "Name", cell: (row) => <Link className="text-link" to={`/patients/${row.patient_id}`}>{row.full_name}</Link> },
    { header: "Born", cell: (row) => `${formatDate(row.date_of_birth)} (${calculateAge(row.date_of_birth)})`, className: "whitespace-nowrap" },
    { header: "Gender", cell: (row) => row.gender },
    { header: "Blood", cell: (row) => row.blood_group ?? "-" },
    { header: "Phone", cell: (row) => row.phone, className: "whitespace-nowrap" },
    { header: "Email", cell: (row) => row.email ?? "-" },
    ...(isAdmin
      ? [{ header: "", cell: (row) => <RowActions label={row.full_name} onEdit={() => setEditing(row)} onDelete={() => setDeleting(row)} /> }]
      : []),
  ];

  return (
    <>
      <PageHeader title="Patients" description={isAdmin ? "Everyone registered at the hospital" : "Patients under your care"}
        action={isAdmin && "Add patient"} onAction={() => setEditing("new")} />
      <SearchBar value={list.search} onChange={list.setSearch} placeholder="Search name, number, phone or email" />
      <DataTable columns={columns} list={list} rowKey={(row) => row.patient_id} empty="No patients yet." />

      {editing && (
        <PatientForm patient={editing === "new" ? null : editing} onClose={() => setEditing(null)}
          onSaved={(saved) => {
            if (editing === "new") navigate(`/patients/${saved.patient_id}`);
            else {
              setEditing(null);
              list.reload();
            }
          }} />
      )}
      {deleting && (
        <ConfirmDelete title="Delete patient" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/patients/${deleting.patient_id}`);
            setDeleting(null);
            list.reload();
          }}>
          Delete {deleting.full_name}? Their appointments, medical records, prescriptions, laboratory reports and
          activity are deleted too. This cannot be undone. Patients with invoices cannot be deleted.
        </ConfirmDelete>
      )}
    </>
  );
}
