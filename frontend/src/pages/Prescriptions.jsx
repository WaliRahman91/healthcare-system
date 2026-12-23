import { useState } from "react";

import { MedicineList } from "../components/ClinicalDetails.jsx";
import DataTable from "../components/DataTable.jsx";
import { FilterSelect } from "../components/FormFields.jsx";
import PrescriptionForm, { PRESCRIPTION_STATUSES } from "../components/forms/PrescriptionForm.jsx";
import { ConfirmDelete } from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import PatientLink from "../components/PatientLink.jsx";
import RowActions from "../components/RowActions.jsx";
import SearchBar from "../components/SearchBar.jsx";
import Status from "../components/Status.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import useList from "../hooks/useList.js";
import api from "../services/api.js";
import { formatDate } from "../utils/format.js";

export default function Prescriptions() {
  const { user, isAdmin } = useAuth();
  const list = useList("/prescriptions", { status: "" });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const columns = [
    { header: "Issued", cell: (row) => formatDate(row.issued_at), className: "whitespace-nowrap" },
    { header: "Patient", cell: (row) => <PatientLink row={row} />, className: "whitespace-nowrap" },
    { header: "Medicines", cell: (row) => <><MedicineList medications={row.medications} />{row.notes && <div className="mt-1 text-muted">{row.notes}</div>}</>, className: "min-w-72" },
    { header: "Doctor", cell: (row) => row.doctor_name },
    { header: "Status", cell: (row) => <Status value={row.status} /> },
    {
      header: "",
      cell: (row) => {
        const canEdit = isAdmin || row.doctor_id === user.doctor_id;
        return (
          <RowActions label={`prescription of ${row.patient_name}`}
            onEdit={canEdit && (() => setEditing(row))} onDelete={canEdit && (() => setDeleting(row))} />
        );
      },
    },
  ];

  const saved = () => {
    setEditing(null);
    setDeleting(null);
    list.reload();
  };

  return (
    <>
      <PageHeader title="Prescriptions" description="Medicines ordered for patients"
        action="New prescription" onAction={() => setEditing("new")} />
      <SearchBar value={list.search} onChange={list.setSearch} placeholder="Search patient or medicine">
        <FilterSelect label="Status" allLabel="All statuses" options={PRESCRIPTION_STATUSES} value={list.filters.status}
          onChange={(event) => list.setFilter("status", event.target.value)} />
      </SearchBar>
      <DataTable columns={columns} list={list} rowKey={(row) => row.id} empty="No prescriptions yet." />

      {editing && <PrescriptionForm prescription={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDelete title="Delete prescription" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/prescriptions/${deleting.id}`);
            saved();
          }}>
          Delete this prescription of {deleting.patient_name}? To keep it in the history, change its status to
          Cancelled instead.
        </ConfirmDelete>
      )}
    </>
  );
}
