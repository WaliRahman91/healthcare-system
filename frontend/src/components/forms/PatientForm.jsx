import api from "../../services/api.js";
import { emptyToNull, toDateInput } from "../../utils/format.js";
import { FieldRow, SelectField, TextField, useForm } from "../FormFields.jsx";
import { FormModal } from "../Modal.jsx";

const GENDERS = ["Female", "Male", "Other"].map((value) => ({ value, label: value }));
const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((value) => ({ value, label: value }));

const EMPTY = {
  full_name: "", date_of_birth: "", gender: "", blood_group: "", phone: "", email: "",
  address: "", emergency_contact_name: "", emergency_contact_phone: "",
};

export default function PatientForm({ patient, onClose, onSaved }) {
  const { values, field } = useForm(
    patient ? Object.fromEntries(Object.keys(EMPTY).map((key) => [key, patient[key] ?? ""])) : EMPTY
  );

  const save = async () => {
    const body = emptyToNull(values);
    const { data } = patient
      ? await api.put(`/patients/${patient.patient_id}`, body)
      : await api.post("/patients", body);
    onSaved(data);
  };

  return (
    <FormModal title={patient ? "Edit patient" : "Add patient"} onClose={onClose} onSubmit={save} wide>
      <TextField label="Full name" required maxLength={120} {...field("full_name")} />
      <FieldRow>
        <TextField label="Date of birth" type="date" required min="1900-01-01" max={toDateInput()} {...field("date_of_birth")} />
        <SelectField label="Gender" required options={GENDERS} placeholder="Choose" {...field("gender")} />
      </FieldRow>
      <FieldRow>
        <TextField label="Phone" type="tel" required minLength={5} maxLength={30} {...field("phone")} />
        <TextField label="Email" type="email" {...field("email")} />
      </FieldRow>
      <FieldRow>
        <SelectField label="Blood group" options={BLOOD_GROUPS} placeholder="Unknown" {...field("blood_group")} />
        <TextField label="Address" maxLength={500} {...field("address")} />
      </FieldRow>
      <FieldRow>
        <TextField label="Emergency contact" maxLength={120} {...field("emergency_contact_name")} />
        <TextField label="Emergency phone" type="tel" maxLength={30} {...field("emergency_contact_phone")} />
      </FieldRow>
    </FormModal>
  );
}
