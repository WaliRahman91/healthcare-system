import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { useAuth } from "../../context/AuthContext.jsx";
import useFetch from "../../hooks/useFetch.js";
import api from "../../services/api.js";
import { emptyToNull, formatDateTime, fromDateTimeInput, toDateTimeInput } from "../../utils/format.js";
import { DoctorSelect, FieldRow, PatientSelect, SelectField, TextArea, TextField, useForm } from "../FormFields.jsx";
import { FormModal } from "../Modal.jsx";

/** Findings can hold numbers, yes/no values and nested objects, written as JSON. */
function parseFinding(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export default function MedicalRecordForm({ record, patientId, onClose, onSaved }) {
  const { user, isAdmin } = useAuth();
  const { values, field } = useForm({
    patient_id: record?.patient_id ?? patientId ?? "",
    doctor_id: record?.doctor_id ?? user.doctor_id ?? "",
    appointment_id: "",
    visit_date: toDateTimeInput(record?.visit_date),
    diagnosis: record?.diagnosis ?? "",
    symptoms: record?.symptoms.join(", ") ?? "",
    doctor_notes: record?.doctor_notes ?? "",
  });
  const vitals = useForm({ temperature: "", blood_pressure: "", heart_rate: "", weight_kg: "", ...record?.vitals });
  const [findings, setFindings] = useState(() =>
    Object.entries(record?.additional_findings ?? {}).map(([name, value]) => ({
      name,
      value: typeof value === "string" ? value : JSON.stringify(value),
    }))
  );

  // A new record can complete one of the patient's open appointments.
  const canLinkAppointment = !record && values.patient_id && values.doctor_id;
  const appointments = useFetch(canLinkAppointment ? "/appointments" : null, {
    patient_id: values.patient_id, doctor_id: values.doctor_id, status: "SCHEDULED", order: "asc",
  });
  const openAppointments = canLinkAppointment ? (appointments.data?.items ?? []) : [];

  const changeFinding = (index, key, value) =>
    setFindings(findings.map((row, position) => (position === index ? { ...row, [key]: value } : row)));

  const save = async () => {
    const { patient_id, doctor_id, appointment_id, ...rest } = values;
    const body = {
      ...emptyToNull(rest),
      visit_date: fromDateTimeInput(values.visit_date),
      symptoms: values.symptoms.split(",").map((text) => text.trim()).filter(Boolean),
      vitals: emptyToNull(vitals.values),
      additional_findings: Object.fromEntries(
        findings.filter((row) => row.name.trim()).map((row) => [row.name.trim(), parseFinding(row.value)])
      ),
    };
    if (record) {
      await api.put(`/medical-records/${record.id}`, body);
    } else {
      const linked = openAppointments.some((row) => row.appointment_id === appointment_id);
      await api.post("/medical-records", {
        ...body, patient_id, doctor_id, appointment_id: linked ? appointment_id : null,
      });
    }
    onSaved();
  };

  return (
    <FormModal title={record ? "Edit medical record" : "New medical record"} onClose={onClose} onSubmit={save} wide>
      <FieldRow>
        <PatientSelect disabled={Boolean(record || patientId)} {...field("patient_id")} />
        <DoctorSelect disabled={Boolean(record) || !isAdmin} {...field("doctor_id")} />
      </FieldRow>
      {openAppointments.length > 0 && (
        <SelectField label="Appointment to mark as completed" placeholder="None"
          options={openAppointments.map((row) => ({
            value: row.appointment_id, label: `${formatDateTime(row.scheduled_at)}, ${row.reason}`,
          }))}
          {...field("appointment_id")} />
      )}
      <FieldRow>
        <TextField label="Visit date" type="datetime-local" required {...field("visit_date")} />
        <TextField label="Diagnosis" required maxLength={200} {...field("diagnosis")} />
      </FieldRow>
      <TextField label="Symptoms" placeholder="Separate with commas: Fever, Cough" {...field("symptoms")} />
      <TextArea label="Doctor's notes" maxLength={5000} {...field("doctor_notes")} />

      <fieldset>
        <legend className="mb-2 font-semibold">Vitals</legend>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <TextField label="Temp. °C" type="number" step="0.1" min="25" max="45" {...vitals.field("temperature")} />
          <TextField label="Pressure" placeholder="120/80" pattern="\d{2,3}/\d{2,3}" title="For example 120/80" {...vitals.field("blood_pressure")} />
          <TextField label="Pulse" type="number" min="20" max="300" {...vitals.field("heart_rate")} />
          <TextField label="Weight kg" type="number" step="0.1" min="0.1" max="500" {...vitals.field("weight_kg")} />
        </div>
      </fieldset>

      <fieldset>
        <legend className="font-semibold">Additional findings</legend>
        <p className="mb-2 text-muted">Any extra fields for this speciality, such as an ECG or an X-ray result.</p>
        <div className="space-y-2">
          {findings.map((row, index) => (
            <div key={index} className="flex gap-2">
              <input className="input w-2/5" aria-label="Finding name" placeholder="Name" value={row.name}
                onChange={(event) => changeFinding(index, "name", event.target.value)} />
              <input className="input" aria-label="Finding value" placeholder="Value" value={row.value}
                onChange={(event) => changeFinding(index, "value", event.target.value)} />
              <button type="button" className="icon-button h-9" aria-label="Remove finding"
                onClick={() => setFindings(findings.filter((_, position) => position !== index))}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <button type="button" className="button" onClick={() => setFindings([...findings, { name: "", value: "" }])}>
            <Plus size={15} aria-hidden="true" /> Add finding
          </button>
        </div>
      </fieldset>
    </FormModal>
  );
}
