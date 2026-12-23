import { CreditCard, Trash2 } from "lucide-react";
import { useState } from "react";

import DataTable from "../components/DataTable.jsx";
import { FieldRow, FilterSelect, PatientSelect, SelectField, TextField, useForm } from "../components/FormFields.jsx";
import Modal, { ConfirmDelete, FormModal } from "../components/Modal.jsx";
import PageHeader from "../components/PageHeader.jsx";
import PatientLink from "../components/PatientLink.jsx";
import RowActions from "../components/RowActions.jsx";
import SearchBar from "../components/SearchBar.jsx";
import Status from "../components/Status.jsx";
import useFetch from "../hooks/useFetch.js";
import useList from "../hooks/useList.js";
import api, { errorMessage } from "../services/api.js";
import { formatDate, formatDateTime, formatMoney, humanize, toDateInput } from "../utils/format.js";

const asOptions = (values) => values.map((value) => ({ value, label: humanize(value) }));
const PAYMENT_STATUSES = asOptions(["UNPAID", "PARTLY_PAID", "PAID"]);
const METHODS = asOptions(["CASH", "CARD", "BANK_TRANSFER", "INSURANCE"]);

export default function Billing() {
  const list = useList("/invoices", { payment_status: "" });
  const [editing, setEditing] = useState(null); // an invoice, or "new"
  const [paying, setPaying] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const columns = [
    { header: "Invoice", cell: (row) => <span className="tabular-nums">{row.invoice_number}</span> },
    { header: "Patient", cell: (row) => <PatientLink row={row} />, className: "whitespace-nowrap" },
    { header: "For", cell: (row) => row.description },
    { header: "Issued", cell: (row) => <>{formatDate(row.issued_on)}<div className="text-xs text-muted">due {formatDate(row.due_on)}</div></>, className: "whitespace-nowrap" },
    { header: "Amount", align: "right", cell: (row) => formatMoney(row.amount) },
    { header: "Open", align: "right", cell: (row) => formatMoney(row.balance) },
    { header: "Status", cell: (row) => <Status value={row.payment_status} /> },
    {
      header: "",
      cell: (row) => (
        <RowActions label={`invoice ${row.invoice_number}`} onEdit={() => setEditing(row)}
          onDelete={row.payments.length === 0 && (() => setDeleting(row))}>
          <button type="button" className="button mr-1 h-8" onClick={() => setPaying(row)}>
            <CreditCard size={15} aria-hidden="true" /> Payments
          </button>
        </RowActions>
      ),
    },
  ];

  const saved = () => {
    setEditing(null);
    setPaying(null);
    setDeleting(null);
    list.reload();
  };

  return (
    <>
      <PageHeader title="Billing" description="Invoices and the payments made for them"
        action="New invoice" onAction={() => setEditing("new")} />
      <SearchBar value={list.search} onChange={list.setSearch} placeholder="Search patient or invoice number">
        <FilterSelect label="Payment status" allLabel="All invoices" options={PAYMENT_STATUSES} value={list.filters.payment_status}
          onChange={(event) => list.setFilter("payment_status", event.target.value)} />
      </SearchBar>
      <DataTable columns={columns} list={list} rowKey={(row) => row.invoice_id} empty="No invoices yet." />

      {editing && <InvoiceForm invoice={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {paying && <PaymentsModal invoice={paying} onClose={() => setPaying(null)} onChanged={(invoice) => {
        setPaying(invoice);
        list.reload();
      }} />}
      {deleting && (
        <ConfirmDelete title="Delete invoice" onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api.delete(`/invoices/${deleting.invoice_id}`);
            saved();
          }}>
          Delete invoice {deleting.invoice_number} of {deleting.patient_name}? This cannot be undone.
        </ConfirmDelete>
      )}
    </>
  );
}

function InvoiceForm({ invoice, onClose, onSaved }) {
  const inTwoWeeks = new Date();
  inTwoWeeks.setDate(inTwoWeeks.getDate() + 14);
  const { values, field } = useForm({
    patient_id: invoice?.patient_id ?? "",
    appointment_id: "",
    description: invoice?.description ?? "",
    amount: invoice?.amount ?? "",
    issued_on: invoice?.issued_on ?? toDateInput(),
    due_on: invoice?.due_on ?? toDateInput(inTwoWeeks),
  });
  const appointments = useFetch(!invoice && values.patient_id ? "/appointments" : null, { patient_id: values.patient_id, limit: 100 });
  const options = (values.patient_id ? (appointments.data?.items ?? []) : []).map((row) => ({
    value: row.appointment_id, label: `${formatDateTime(row.scheduled_at)}, ${row.doctor_name}`,
  }));

  const save = async () => {
    const { patient_id, appointment_id, ...body } = values;
    if (invoice) {
      await api.put(`/invoices/${invoice.invoice_id}`, body);
    } else {
      const linked = options.some((option) => option.value === appointment_id);
      await api.post("/invoices", { ...body, patient_id, appointment_id: linked ? appointment_id : null });
    }
    onSaved();
  };

  return (
    <FormModal title={invoice ? `Edit invoice ${invoice.invoice_number}` : "New invoice"} onClose={onClose} onSubmit={save}>
      <PatientSelect disabled={Boolean(invoice)} {...field("patient_id")} />
      {!invoice && <SelectField label="Appointment" options={options} placeholder="Not linked" {...field("appointment_id")} />}
      <TextField label="Description" required maxLength={255} placeholder="Consultation" {...field("description")} />
      <TextField label="Amount" type="number" required min="0.01" step="0.01" {...field("amount")} />
      <FieldRow>
        <TextField label="Issued on" type="date" required {...field("issued_on")} />
        <TextField label="Due on" type="date" required min={values.issued_on} {...field("due_on")} />
      </FieldRow>
    </FormModal>
  );
}

/** Shows the payments of one invoice. A payment can be added or removed. */
function PaymentsModal({ invoice, onClose, onChanged }) {
  const { values, setValue, field } = useForm({ amount: invoice.balance.toFixed(2), method: "CASH" });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const send = async (request) => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await request();
      setValue("amount", data.balance.toFixed(2));
      onChanged(data);
    } catch (problem) {
      setError(errorMessage(problem));
    }
    setBusy(false);
  };

  const url = `/invoices/${invoice.invoice_id}/payments`;

  return (
    <Modal title={`Payments for invoice ${invoice.invoice_number}`} onClose={onClose}>
      <div className="space-y-4 px-5 py-4">
        <p>
          {invoice.patient_name}: {formatMoney(invoice.amount_paid)} of {formatMoney(invoice.amount)} paid,{" "}
          <span className="font-semibold">{formatMoney(invoice.balance)} open</span>
        </p>
        {invoice.payments.length === 0 && <p className="text-muted">No payments yet.</p>}
        <ul className="divide-y divide-line">
          {invoice.payments.map((payment) => (
            <li key={payment.payment_id} className="flex items-center gap-4 py-1">
              <span className="w-28">{formatDate(payment.paid_at)}</span>
              <span className="flex-1 text-muted">{humanize(payment.method)}</span>
              <span className="tabular-nums">{formatMoney(payment.amount)}</span>
              <button type="button" className="icon-button hover:text-bad" disabled={busy}
                aria-label={`Remove payment of ${formatMoney(payment.amount)}`}
                onClick={() => send(() => api.delete(`${url}/${payment.payment_id}`))}>
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
        {invoice.balance > 0 && (
          <form className="space-y-4 border-t border-line pt-4" onSubmit={(event) => {
            event.preventDefault();
            send(() => api.post(url, values));
          }}>
            <FieldRow>
              <TextField label="Amount" type="number" required min="0.01" max={invoice.balance} step="0.01" {...field("amount")} />
              <SelectField label="Method" required options={METHODS} {...field("method")} />
            </FieldRow>
            <button type="submit" className="button button-primary" disabled={busy}>Add payment</button>
          </form>
        )}
        {error && <p role="alert" className="text-bad">{error}</p>}
      </div>
    </Modal>
  );
}
