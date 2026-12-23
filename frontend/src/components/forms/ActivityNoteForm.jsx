import api from "../../services/api.js";
import { TextArea, useForm } from "../FormFields.jsx";
import { FormModal } from "../Modal.jsx";

export default function ActivityNoteForm({ note, patientId, onClose, onSaved }) {
  const { values, field } = useForm({ description: note?.description ?? "" });

  const save = async () => {
    if (note) await api.put(`/patient-activity/${note.id}`, values);
    else await api.post("/patient-activity", { ...values, patient_id: patientId });
    onSaved();
  };

  return (
    <FormModal title={note ? "Edit note" : "New note"} onClose={onClose} onSubmit={save}>
      <TextArea label="Note" required maxLength={1000} {...field("description")} />
    </FormModal>
  );
}
