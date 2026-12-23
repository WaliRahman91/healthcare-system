import { useId, useState } from "react";

import useFetch from "../hooks/useFetch.js";

/** Values of a form, plus the props that connect one field to its value. */
export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const setValue = (name, value) => setValues((previous) => ({ ...previous, [name]: value }));
  const field = (name) => ({
    value: values[name] ?? "",
    onChange: (event) => setValue(name, event.target.value),
  });
  return { values, setValue, field };
}

export function FieldRow({ children }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}

function Label({ id, label, required, children }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">
        {label}
        {!required && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      {children}
    </div>
  );
}

export function TextField({ label, required = false, ...props }) {
  const id = useId();
  return (
    <Label id={id} label={label} required={required}>
      <input id={id} className="input" required={required} {...props} />
    </Label>
  );
}

export function TextArea({ label, required = false, rows = 3, ...props }) {
  const id = useId();
  return (
    <Label id={id} label={label} required={required}>
      <textarea id={id} className="input" rows={rows} required={required} {...props} />
    </Label>
  );
}

/** options: [{ value, label }] */
export function SelectField({ label, required = false, options, placeholder, ...props }) {
  const id = useId();
  return (
    <Label id={id} label={label} required={required}>
      <select id={id} className="input" required={required} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </Label>
  );
}

export function PatientSelect(props) {
  const { data, loading, error } = useFetch("/patients", { limit: 500 });
  const options = (data?.items ?? []).map((patient) => ({
    value: patient.patient_id,
    label: `${patient.full_name} (${patient.patient_number})`,
  }));
  return (
    <SelectField label="Patient" required options={options}
      placeholder={error ?? (loading ? "Loading patients..." : "Choose a patient")} {...props} />
  );
}

export function DoctorSelect(props) {
  const { data, loading, error } = useFetch("/doctors", { limit: 500 });
  const options = (data?.items ?? [])
    .filter((doctor) => doctor.is_active || doctor.doctor_id === props.value)
    .map((doctor) => ({ value: doctor.doctor_id, label: `${doctor.full_name}, ${doctor.specialization}` }));
  return (
    <SelectField label="Doctor" required options={options}
      placeholder={error ?? (loading ? "Loading doctors..." : "Choose a doctor")} {...props} />
  );
}

/** Small drop-down used next to a search box. */
export function FilterSelect({ label, options, allLabel, ...props }) {
  return (
    <select aria-label={label} className="input w-auto" {...props}>
      <option value="">{allLabel}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  );
}
