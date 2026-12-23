import { useState } from "react";

import DataTable from "../components/DataTable.jsx";
import { FilterSelect } from "../components/FormFields.jsx";
import DoctorForm from "../components/forms/DoctorForm.jsx";
import { ConfirmDelete } from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import RowActions from "../components/RowActions.jsx";
import SearchBar from "../components/SearchBar.jsx";
import useFetch from "../hooks/useFetch.js";
import useList from "../hooks/useList.js";
import api from "../services/api.js";
import { formatMoney } from "../utils/format.js";

export default function Doctors() {
  const list = useList("/doctors", { department_id: "" });
  const departments = useFetch("/departments");
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const columns = [
    {
      header: "Name",
      cell: (row) => (
        <>
          <span className="font-medium">{row.full_name}</span>
          {!row.is_active && <span className="text-muted"> (inactive)</span>}
          <div className="text-xs text-muted">{row.license_number}</div>
        </>
      ),
    },
    { header: "Specialization", cell: (row) => row.specialization },
    { header: "Department", cell: (row) => row.department_name ?? "-" },
    { header: "Contact", cell: (row) => <>{row.email}<div className="text-xs text-muted">{row.phone}</div></> },
    { header: "Experience", align: "right", cell: (row) => `${row.years_of_experience} years` },
    { header: "Fee", align: "right", cell: (row) => formatMoney(row.consultation_fee) },
    { header: "", cell: (row) => <RowActions label={row.full_name} onEdit={() => setEditing(row)} onDelete={() => setDeleting(row)} /> },
  ];

  const saved = () => {
    setEditing(null);
    setDeleting(null);
    list.reload();
  };

  return (
    <>
      <PageHeader title="Doctors" description="Doctors can log in with their email address"
        action="Add doctor" onAction={() => setEditing("new")} />
      <SearchBar value={list.search} onChange={list.setSearch} placeholder="Search name, specialization or license">
        <FilterSelect label="Department" allLabel="All departments" value={list.filters.department_id}
          options={(departments.data?.items ?? []).map((row) => ({ value: row.department_id, label: row.name }))}
          onChange={(event) => list.setFilter("department_id", event.target.value)} />
      </SearchBar>
      <DataTable columns={columns} list={list} rowKey={(row) => row.doctor_id} empty="No doctors yet." />

      {editing && <DoctorForm doctor={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDelete title="Delete doctor" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/doctors/${deleting.doctor_id}`);
            saved();
          }}>
          Delete {deleting.full_name}? A doctor with appointments or medical documents cannot be deleted. Edit the
          doctor and remove the Active mark instead.
        </ConfirmDelete>
      )}
    </>
  );
}
