import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { errorMessage } from "../services/api.js";

/** Dialog window. The native <dialog> element handles focus and the Esc key. */
export default function Modal({ title, onClose, wide = false, children }) {
  const dialog = useRef(null);

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={`m-auto max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto rounded-md border border-line bg-surface text-ink shadow-xl backdrop:bg-ink/40 ${wide ? "max-w-3xl" : "max-w-xl"}`}
    >
      <div className="sticky top-0 z-10 flex h-13 items-center justify-between border-b border-line bg-surface px-5">
        <h2 className="text-base font-semibold">{title}</h2>
        <button type="button" className="icon-button -mr-2" aria-label="Close" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** Modal with a form. onSubmit does the request and may throw its error. */
export function FormModal({ title, onClose, onSubmit, submitLabel = "Save", danger = false, wide, children }) {
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit();
    } catch (problem) {
      // Only request errors have a message for the user. Show others in the console.
      if (!problem.isAxiosError) console.error(problem);
      setError(errorMessage(problem));
      setSaving(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose} wide={wide}>
      <form onSubmit={submit}>
        <div className="space-y-4 px-5 py-4">{children}</div>
        <div className="sticky bottom-0 border-t border-line bg-surface px-5 py-3">
          {error && (
            <p role="alert" className="mb-3 rounded border border-bad/30 bg-bad-soft px-3 py-2 text-bad">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="button" onClick={onClose}>Cancel</button>
            <button type="submit" disabled={saving} className={`button ${danger ? "button-danger" : "button-primary"}`}>
              {saving ? "Please wait..." : submitLabel}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function ConfirmDelete({ title, children, onClose, onConfirm }) {
  return (
    <FormModal title={title} onClose={onClose} onSubmit={onConfirm} submitLabel="Delete" danger>
      <p>{children}</p>
    </FormModal>
  );
}
