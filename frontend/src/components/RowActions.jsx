import { Pencil, Trash2 } from "lucide-react";

export default function RowActions({ label, onEdit, onDelete, children }) {
  return (
    <div className="-my-1 flex justify-end">
      {children}
      {onEdit && (
        <button type="button" className="icon-button" title="Edit" aria-label={`Edit ${label}`} onClick={onEdit}>
          <Pencil size={16} />
        </button>
      )}
      {onDelete && (
        <button type="button" className="icon-button hover:text-bad" title="Delete" aria-label={`Delete ${label}`} onClick={onDelete}>
          <Trash2 size={16} />
        </button>
      )}
    </div>
  );
}
