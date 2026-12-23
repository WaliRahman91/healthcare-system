import { useAuth } from "../../context/AuthContext.jsx";
import api from "../../services/api.js";
import { fromDateTimeInput, humanize, toDateTimeInput } from "../../utils/format.js";
import { DoctorSelect, FieldRow, PatientSelect, SelectField, TextField, useForm } from "../FormFields.jsx";
import { FormModal } from "../Modal.jsx";

export const APPOINTMENT_STATUSES = ["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"].map((value) => ({
  value,
  label: humanize(value),
}));

export default function AppointmentForm({ appointment, patientId, onClose, onSaved }) {
  const { user, isAdmin } = useAuth();
  const { values, field } = useForm({
    patient_id: appointment?.patient_id ?? patientId ?? "",
    doctor_id: appointment?.doctor_id ?? user.doctor_id ?? "",
    scheduled_at: appointment ? toDateTimeInput(appointment.scheduled_at) : "",
    duration_minutes: appointment?.duration_minutes ?? 30,
    reason: appointment?.reason ?? "",
    status: appointment?.status ?? "SCHEDULED",
  });

  const save = async () => {
    const body = { ...values, scheduled_at: fromDateTimeInput(values.scheduled_at) };
    if (appointment) await api.put(`/appointments/${appointment.appointment_id}`, body);
    else await api.post("/appointments", body);
    onSaved();
  };

  return (
    <FormModal title={appointment ? "Edit appointment" : "New appointment"} onClose={onClose} onSubmit={save}>
      <PatientSelect disabled={Boolean(patientId)} {...field("patient_id")} />
      <DoctorSelect disabled={!isAdmin} {...field("doctor_id")} />
      <FieldRow>
        <TextField label="Date and time" type="datetime-local" required {...field("scheduled_at")} />
        <TextField label="Length in minutes" type="number" required min="5" max="240" {...field("duration_minutes")} />
      </FieldRow>
      <TextField label="Reason" required maxLength={255} {...field("reason")} />
      {appointment && <SelectField label="Status" required options={APPOINTMENT_STATUSES} {...field("status")} />}
    </FormModal>
  );
}
