const CURRENCY = import.meta.env.VITE_CURRENCY || "USD";

const money = new Intl.NumberFormat("en", { style: "currency", currency: CURRENCY });
const dateOnly = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const dateAndTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});

export const formatMoney = (value) => money.format(value);

/** "2026-05-01" is a calendar day. Adding a time keeps it in the local timezone. */
export const formatDate = (value) =>
  value ? dateOnly.format(new Date(value.length === 10 ? `${value}T00:00` : value)) : "-";

export const formatDateTime = (value) => (value ? dateAndTime.format(new Date(value)) : "-");

export const formatMonth = (value) =>
  new Intl.DateTimeFormat("en-GB", { month: "short" }).format(new Date(`${value}-01T00:00`));

const pad = (number) => String(number).padStart(2, "0");

/** Local date for <input type="date"> */
export function toDateInput(value = new Date()) {
  const date = new Date(value);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local date and time for <input type="datetime-local"> */
export function toDateTimeInput(value = new Date()) {
  const date = new Date(value);
  return `${toDateInput(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The API expects a time with its timezone. */
export const fromDateTimeInput = (value) => new Date(value).toISOString();

export function calculateAge(dateOfBirth) {
  const birth = new Date(`${dateOfBirth}T00:00`);
  const today = new Date();
  const hadBirthday =
    today.getMonth() > birth.getMonth() ||
    (today.getMonth() === birth.getMonth() && today.getDate() >= birth.getDate());
  return today.getFullYear() - birth.getFullYear() - (hadBirthday ? 0 : 1);
}

/** NO_SHOW becomes "No show", affected_joint becomes "Affected joint", ecg becomes "ECG". */
export function humanize(value) {
  const words = String(value).replaceAll("_", " ").trim();
  const text = words === words.toUpperCase() ? words.toLowerCase() : words;
  return (text.charAt(0).toUpperCase() + text.slice(1))
    .replace(/\b(ecg|mri|st)\b/gi, (word) => word.toUpperCase())
    .replace(/^X ray\b/, "X-ray");
}

/** Empty form fields are sent as null. */
export const emptyToNull = (values) =>
  Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, value === "" ? null : value])
  );
