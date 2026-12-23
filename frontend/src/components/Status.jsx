import { humanize } from "../utils/format.js";

const TONES = {
  good: "bg-good",
  warn: "bg-warn",
  bad: "bg-bad",
  info: "bg-link",
  off: "bg-[#93a1a9]",
};

const STATUS_TONES = {
  SCHEDULED: "info", COMPLETED: "good", CANCELLED: "off", NO_SHOW: "bad",
  ACTIVE: "info", PENDING: "warn",
  PAID: "good", PARTLY_PAID: "warn", UNPAID: "bad",
  LOW: "bad", HIGH: "bad", ABNORMAL: "bad", NORMAL: "good",
};

/** A coloured dot with a word, so the meaning never depends on colour alone. */
export default function Status({ value }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden="true" className={`size-2 rounded-full ${TONES[STATUS_TONES[value] ?? "off"]}`} />
      {humanize(value)}
    </span>
  );
}
