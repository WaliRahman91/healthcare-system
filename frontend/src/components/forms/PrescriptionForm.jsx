import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { useAuth } from "../../context/AuthContext.jsx";
import useFetch from "../../hooks/useFetch.js";
import api from "../../services/api.js";
import { emptyToNull, formatDate, humanize } from "../../utils/format.js";
import { DoctorSelect, FieldRow, PatientSelect, SelectField, TextArea, TextField, useForm } from "../FormFields.jsx";
import { FormModal } from "../Modal.jsx";

export const PRESCRIPTION_STATUSES = ["ACTIVE", "COMPLETED", "CANCELLED"].map((value) => ({
  value,
  label: humanize(value),
}));

const EMPTY_MEDICINE = { name: "", dosage: "", frequency: "", duration_days: "", instructions: "" };

export default function PrescriptionForm({ prescription, patientId, onClose, onSaved }) {
  const { user, isAdmin } = useAuth();
  const { values, field } = useForm({
    patient_id: prescription?.patient_id ?? patientId ?? "",
    doctor_id: prescription?.doctor_id ?? user.doctor_id ?? "",
    medical_record_id: "",
    status: prescription?.status ?? "ACTIVE",
    notes: prescription?.notes ?? "",
  });
  const [medicines, setMedicines] = useState(
    () => prescription?.medications.map((row) => ({ ...EMPTY_MEDICINE, ...row })) ?? [EMPTY_MEDICINE]
  );

  const recordsUrl = !prescription && values.patient_id ? "/medical-records" : null;
  const records = useFetch(recordsUrl, { patient_id: values.patient_id });
  const patientRecords = recordsUrl ? (records.data?.items ?? []) : [];

  const medicineField = (index, name) => ({
    value: medicines[index][name],
    onChange: (event) =>
      setMedicines(medicines.map((row, position) => (position === index ? { ...row, [name]: event.target.value } : row))),
  });

  const save = async () => {
    const body = {
      medications: medicines.map(emptyToNull),
      status: values.status,
      notes: values.notes || null,
    };
    if (prescription) {
      await api.put(`/prescriptions/${prescription.id}`, body);
    } else {
      const linked = patientRecords.some((row) => row.id === values.medical_record_id);
      await api.post("/prescriptions", {
        ...body,
        patient_id: values.patient_id,
        doctor_id: values.doctor_id,
        medical_record_id: linked ? values.medical_record_id : null,
      });
    }
    onSaved();
  };

  return (
    <FormModal title={prescription ? "Edit prescription" : "New prescription"} onClose={onClose} onSubmit={save} wide>
      <FieldRow>
        <PatientSelect disabled={Boolean(prescription || patientId)} {...field("patient_id")} />
        <DoctorSelect disabled={Boolean(prescription) || !isAdmin} {...field("doctor_id")} />
      </FieldRow>
      <FieldRow>
        {!prescription && (
          <SelectField label="For diagnosis" placeholder="Not linked"
            options={patientRecords.map((row) => ({ value: row.id, label: `${row.diagnosis}, ${formatDate(row.visit_date)}` }))}
            {...field("medical_record_id")} />
        )}
        <SelectField label="Status" required options={PRESCRIPTION_STATUSES} {...field("status")} />
      </FieldRow>

      <fieldset className="space-y-3">
        <legend className="mb-2 font-semibold">Medicines</legend>
        {medicines.map((_, index) => (
          <div key={index} className="space-y-3 border-l-2 border-line pl-3">
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1.5fr_auto]">
              <TextField label="Medicine" required maxLength={120} {...medicineField(index, "name")} />
              <TextField label="Dosage" required maxLength={60} placeholder="500 mg" {...medicineField(index, "dosage")} />
              <TextField label="Frequency" required maxLength={80} placeholder="Twice a day" {...medicineField(index, "frequency")} />
              <button type="button" className="icon-button self-end disabled:opacity-30" aria-label="Remove medicine"
                disabled={medicines.length === 1}
                onClick={() => setMedicines(medicines.filter((_, position) => position !== index))}>
                <Trash2 size={16} />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_3fr]">
              <TextField label="Days" type="number" min="1" max="3650" {...medicineField(index, "duration_days")} />
              <TextField label="Instructions" maxLength={300} {...medicineField(index, "instructions")} />
            </div>
          </div>
        ))}
        <button type="button" className="button" onClick={() => setMedicines([...medicines, EMPTY_MEDICINE])}>
          <Plus size={15} aria-hidden="true" /> Add medicine
        </button>
      </fieldset>
      <TextArea label="Notes" rows={2} maxLength={2000} {...field("notes")} />
    </FormModal>
  );
}
