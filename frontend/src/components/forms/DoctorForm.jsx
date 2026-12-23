import useFetch from "../../hooks/useFetch.js";
import api from "../../services/api.js";
import { emptyToNull } from "../../utils/format.js";
import { FieldRow, SelectField, TextField, useForm } from "../FormFields.jsx";
import { FormModal } from "../Modal.jsx";

const EMPTY = {
  full_name: "", email: "", phone: "", department_id: "", specialization: "",
  license_number: "", consultation_fee: "", years_of_experience: "",
};

export default function DoctorForm({ doctor, onClose, onSaved }) {
  const departments = useFetch("/departments");
  const { values, setValue, field } = useForm(
    doctor
      ? { ...Object.fromEntries(Object.keys(EMPTY).map((key) => [key, doctor[key] ?? ""])), is_active: doctor.is_active }
      : { ...EMPTY, is_active: true, password: "" }
  );

  const save = async () => {
    const body = emptyToNull(values);
    if (doctor) await api.put(`/doctors/${doctor.doctor_id}`, body);
    else await api.post("/doctors", body);
    onSaved();
  };

  const options = (departments.data?.items ?? []).map((row) => ({ value: row.department_id, label: row.name }));

  return (
    <FormModal title={doctor ? "Edit doctor" : "Add doctor"} onClose={onClose} onSubmit={save} wide>
      <FieldRow>
        <TextField label="Full name" required maxLength={120} placeholder="Dr. ..." {...field("full_name")} />
        <SelectField label="Department" required options={options} placeholder="Choose a department" {...field("department_id")} />
      </FieldRow>
      <FieldRow>
        <TextField label="Specialization" required maxLength={100} {...field("specialization")} />
        <TextField label="License number" required maxLength={50} {...field("license_number")} />
      </FieldRow>
      <FieldRow>
        <TextField label="Consultation fee" type="number" required min="0" step="0.01" {...field("consultation_fee")} />
        <TextField label="Years of experience" type="number" required min="0" max="70" {...field("years_of_experience")} />
      </FieldRow>
      <FieldRow>
        <TextField label="Email (used to log in)" type="email" required {...field("email")} />
        <TextField label="Phone" type="tel" maxLength={30} {...field("phone")} />
      </FieldRow>
      {doctor ? (
        <label className="flex items-center gap-2">
          <input type="checkbox" className="size-4 accent-brand" checked={values.is_active}
            onChange={(event) => setValue("is_active", event.target.checked)} />
          Active: can log in and receive new appointments
        </label>
      ) : (
        <TextField label="First password" type="password" required minLength={8} autoComplete="new-password"
          placeholder="At least 8 characters" {...field("password")} />
      )}
    </FormModal>
  );
}
