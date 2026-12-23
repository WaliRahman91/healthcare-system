import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import api from "../../services/api.js";
import { emptyToNull, humanize } from "../../utils/format.js";
import { DoctorSelect, FieldRow, PatientSelect, SelectField, TextArea, TextField, useForm } from "../FormFields.jsx";
import { FormModal } from "../Modal.jsx";

const asOptions = (values) => values.map((value) => ({ value, label: humanize(value) }));
export const LAB_STATUSES = asOptions(["PENDING", "COMPLETED"]);
const FLAGS = asOptions(["NORMAL", "LOW", "HIGH", "ABNORMAL"]);

const EMPTY_RESULT = { parameter: "", value: "", unit: "", reference_range: "", flag: "NORMAL" };

/** "13.4" is stored as a number, "Yellow" as text. */
const toNumberIfPossible = (value) => {
  const text = String(value).trim();
  return text !== "" && Number.isFinite(Number(text)) ? Number(text) : text;
};

export default function LabReportForm({ report, patientId, onClose, onSaved }) {
  const { values, field } = useForm({
    patient_id: report?.patient_id ?? patientId ?? "",
    doctor_id: report?.doctor_id ?? "",
    test_name: report?.test_name ?? "",
    category: report?.category ?? "",
    status: report?.status ?? "PENDING",
    remarks: report?.remarks ?? "",
  });
  const [results, setResults] = useState(() => report?.results.map((row) => ({ ...EMPTY_RESULT, ...row })) ?? []);

  const change = (index, name) => (event) =>
    setResults(results.map((row, position) => (position === index ? { ...row, [name]: event.target.value } : row)));

  const save = async () => {
    const { patient_id, doctor_id, ...rest } = emptyToNull(values);
    const body = {
      ...rest,
      results: results.map((row) => ({ ...emptyToNull(row), value: toNumberIfPossible(row.value) })),
    };
    if (report) await api.put(`/lab-reports/${report.id}`, body);
    else await api.post("/lab-reports", { ...body, patient_id, doctor_id });
    onSaved();
  };

  return (
    <FormModal title={report ? "Edit laboratory report" : "New laboratory report"} onClose={onClose} onSubmit={save} wide>
      <FieldRow>
        <PatientSelect disabled={Boolean(report || patientId)} {...field("patient_id")} />
        <DoctorSelect label="Requested by" disabled={Boolean(report)} {...field("doctor_id")} />
      </FieldRow>
      <FieldRow>
        <TextField label="Test name" required maxLength={120} {...field("test_name")} />
        <TextField label="Category" maxLength={80} placeholder="Haematology" {...field("category")} />
      </FieldRow>
      <SelectField label="Status" required options={LAB_STATUSES} {...field("status")} />

      <fieldset>
        <legend className="mb-2 font-semibold">Results</legend>
        <div className="space-y-3">
          {results.map((row, index) => (
            <div key={index} className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1.3fr_1.2fr_auto]">
              <input className="input" aria-label="Parameter" placeholder="Parameter" required value={row.parameter} onChange={change(index, "parameter")} />
              <input className="input" aria-label="Value" placeholder="Value" required value={row.value} onChange={change(index, "value")} />
              <input className="input" aria-label="Unit" placeholder="Unit" value={row.unit} onChange={change(index, "unit")} />
              <input className="input" aria-label="Normal range" placeholder="Normal range" value={row.reference_range} onChange={change(index, "reference_range")} />
              <select className="input" aria-label="Flag" value={row.flag} onChange={change(index, "flag")}>
                {FLAGS.map((flag) => <option key={flag.value} value={flag.value}>{flag.label}</option>)}
              </select>
              <button type="button" className="icon-button h-9" aria-label="Remove result"
                onClick={() => setResults(results.filter((_, position) => position !== index))}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <button type="button" className="button" onClick={() => setResults([...results, EMPTY_RESULT])}>
            <Plus size={15} aria-hidden="true" /> Add result
          </button>
        </div>
      </fieldset>
      <TextArea label="Remarks" rows={2} maxLength={2000} {...field("remarks")} />
    </FormModal>
  );
}
