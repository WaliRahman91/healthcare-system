import { useState } from "react";

import DataTable from "../components/DataTable.jsx";
import { FieldRow, TextArea, TextField, useForm } from "../components/FormFields.jsx";
import Modal, { ConfirmDelete, FormModal } from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import RowActions from "../components/RowActions.jsx";
import useFetch from "../hooks/useFetch.js";
import api from "../services/api.js";
import { emptyToNull } from "../utils/format.js";

export default function Departments() {
  const { data, loading, error, reload } = useFetch("/departments");
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [showingStaff, setShowingStaff] = useState(null);

  const columns = [
    { header: "Department", cell: (row) => <><span className="font-medium">{row.name}</span><div className="text-muted">{row.description}</div></> },
    { header: "Location", cell: (row) => row.location },
    { header: "Phone", cell: (row) => row.phone ?? "-", className: "whitespace-nowrap" },
    { header: "Doctors", align: "right", cell: (row) => row.doctor_count },
    {
      header: "All staff",
      align: "right",
      cell: (row) =>
        row.staff_count > 0 ? (
          <button type="button" className="text-link" aria-label={`Show ${row.staff_count} staff of ${row.name}`} onClick={() => setShowingStaff(row)}>
            {row.staff_count}
          </button>
        ) : 0,
    },
    { header: "", cell: (row) => <RowActions label={row.name} onEdit={() => setEditing(row)} onDelete={() => setDeleting(row)} /> },
  ];

  const saved = () => {
    setEditing(null);
    setDeleting(null);
    reload();
  };

  return (
    <>
      <PageHeader title="Departments" description="Where doctors and other staff work"
        action="Add department" onAction={() => setEditing("new")} />
      <DataTable columns={columns} list={{ rows: data?.items ?? [], total: 0, loading, error }}
        rowKey={(row) => row.department_id} empty="No departments yet." />

      {editing && <DepartmentForm department={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {showingStaff && <StaffModal department={showingStaff} onClose={() => setShowingStaff(null)} />}
      {deleting && (
        <ConfirmDelete title="Delete department" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/departments/${deleting.department_id}`);
            saved();
          }}>
          Delete {deleting.name}? A department that still has staff cannot be deleted.
        </ConfirmDelete>
      )}
    </>
  );
}

function DepartmentForm({ department, onClose, onSaved }) {
  const { values, field } = useForm({
    name: department?.name ?? "", location: department?.location ?? "",
    phone: department?.phone ?? "", description: department?.description ?? "",
  });
  const save = async () => {
    const body = emptyToNull(values);
    if (department) await api.put(`/departments/${department.department_id}`, body);
    else await api.post("/departments", body);
    onSaved();
  };
  return (
    <FormModal title={department ? "Edit department" : "Add department"} onClose={onClose} onSubmit={save}>
      <TextField label="Name" required maxLength={100} {...field("name")} />
      <FieldRow>
        <TextField label="Location" required maxLength={100} {...field("location")} />
        <TextField label="Phone" type="tel" maxLength={30} {...field("phone")} />
      </FieldRow>
      <TextArea label="Description" rows={2} maxLength={500} {...field("description")} />
    </FormModal>
  );
}

function StaffModal({ department, onClose }) {
  const { data, loading, error } = useFetch(`/departments/${department.department_id}/staff`);
  const columns = [
    { header: "Name", cell: (row) => <>{row.full_name}{!row.is_active && <span className="text-muted"> (inactive)</span>}</> },
    { header: "Job", cell: (row) => row.job_title },
    { header: "Contact", cell: (row) => <>{row.email}<div className="text-xs text-muted">{row.phone}</div></> },
  ];
  return (
    <Modal title={`${department.name} staff`} onClose={onClose} wide>
      <div className="p-5">
        <DataTable columns={columns} list={{ rows: data?.items ?? [], total: 0, loading, error }} rowKey={(row) => row.staff_id} />
      </div>
    </Modal>
  );
}
