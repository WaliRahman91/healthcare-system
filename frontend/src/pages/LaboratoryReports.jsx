import { useState } from "react";

import { LabResults } from "../components/ClinicalDetails.jsx";
import DataTable from "../components/DataTable.jsx";
import { FilterSelect } from "../components/FormFields.jsx";
import LabReportForm, { LAB_STATUSES } from "../components/forms/LabReportForm.jsx";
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

export default function LaboratoryReports() {
  const { isAdmin } = useAuth();
  const list = useList("/lab-reports", { status: "" });
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const columns = [
    { header: "Ordered", cell: (row) => formatDate(row.ordered_at), className: "whitespace-nowrap" },
    { header: "Patient", cell: (row) => <PatientLink row={row} />, className: "whitespace-nowrap" },
    { header: "Test", cell: (row) => <><span className="font-medium">{row.test_name}</span><div className="text-xs text-muted">{row.category}</div></>, className: "min-w-36" },
    { header: "Results", cell: (row) => <><LabResults results={row.results} />{row.remarks && <div className="mt-1 text-muted">{row.remarks}</div>}</>, className: "min-w-96" },
    { header: "Requested by", cell: (row) => row.doctor_name },
    { header: "Status", cell: (row) => <Status value={row.status} /> },
    ...(isAdmin
      ? [{ header: "", cell: (row) => <RowActions label={`${row.test_name} of ${row.patient_name}`} onEdit={() => setEditing(row)} onDelete={() => setDeleting(row)} /> }]
      : []),
  ];

  const saved = () => {
    setEditing(null);
    setDeleting(null);
    list.reload();
  };

  return (
    <>
      <PageHeader title="Laboratory reports" description="Test orders and results"
        action={isAdmin && "New report"} onAction={() => setEditing("new")} />
      <SearchBar value={list.search} onChange={list.setSearch} placeholder="Search patient or test">
        <FilterSelect label="Status" allLabel="All statuses" options={LAB_STATUSES} value={list.filters.status}
          onChange={(event) => list.setFilter("status", event.target.value)} />
      </SearchBar>
      <DataTable columns={columns} list={list} rowKey={(row) => row.id} empty="No laboratory reports yet." />

      {editing && <LabReportForm report={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDelete title="Delete laboratory report" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/lab-reports/${deleting.id}`);
            saved();
          }}>
          Delete the {deleting.test_name} report of {deleting.patient_name}? This cannot be undone.
        </ConfirmDelete>
      )}
    </>
  );
}
