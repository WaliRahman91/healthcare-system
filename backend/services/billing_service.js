import { createFilter, query } from "../database/postgres.js";

/**
 * Invoices with their payments.
 *
 * What has been paid, the balance and the status are calculated from the
 * payments and never stored.
 */
export async function findInvoices({ invoice_id, patient_id, payment_status, pattern, limit = 500, offset = 0 }) {
  const filter = createFilter();
  if (invoice_id) filter.add("b.invoice_id = ?", invoice_id);
  if (patient_id) filter.add("b.patient_id = ?", patient_id);
  if (payment_status) filter.add("b.payment_status = ?", payment_status);
  if (pattern) {
    filter.add(
      "(p.full_name ILIKE ? OR p.patient_number::text LIKE ? OR p.phone ILIKE ? OR p.email ILIKE ?"
        + " OR b.invoice_number::text LIKE ?)",
      pattern
    );
  }
  const invoices = await query(
    `WITH bills AS (
         SELECT i.invoice_id, i.invoice_number, i.patient_id, i.appointment_id, i.description,
                i.amount, i.issued_on, i.due_on,
                COALESCE(paid.total, 0)            AS amount_paid,
                i.amount - COALESCE(paid.total, 0) AS balance,
                CASE
                    WHEN COALESCE(paid.total, 0) >= i.amount THEN 'PAID'
                    WHEN COALESCE(paid.total, 0) > 0         THEN 'PARTLY_PAID'
                    ELSE 'UNPAID'
                END AS payment_status
         FROM invoices i
         LEFT JOIN (
             SELECT invoice_id, SUM(amount) AS total
             FROM payments
             GROUP BY invoice_id
         ) paid ON paid.invoice_id = i.invoice_id
     )
     SELECT b.*, p.full_name AS patient_name, p.patient_number, COUNT(*) OVER () AS total
     FROM bills b
     JOIN patients p ON p.patient_id = b.patient_id
     ${filter.where()}
     ORDER BY b.issued_on DESC, b.invoice_number DESC
     LIMIT ${filter.value(limit)} OFFSET ${filter.value(offset)}`,
    filter.values
  );
  if (invoices.length === 0) return [];

  const payments = await query(
    `SELECT payment_id, invoice_id, amount, method, paid_at
     FROM payments
     WHERE invoice_id = ANY($1::uuid[])
     ORDER BY paid_at`,
    [invoices.map((invoice) => invoice.invoice_id)]
  );
  return invoices.map((invoice) => ({
    ...invoice,
    payments: payments.filter((payment) => payment.invoice_id === invoice.invoice_id),
  }));
}
