import { Plus } from "lucide-react";

export default function PageHeader({ title, description, action, onAction }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {description && <p className="mt-0.5 text-muted">{description}</p>}
      </div>
      {action && (
        <button type="button" className="button button-primary" onClick={onAction}>
          <Plus size={16} aria-hidden="true" />
          {action}
        </button>
      )}
    </div>
  );
}
