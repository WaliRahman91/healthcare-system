// Invoices and payments. Only administrators can use these endpoints.
import { Router } from "express";

import { query, transaction } from "../database/postgres.js";
import { findInvoices } from "../services/billing_service.js";
import { ensurePatient, logActivity, toLikePattern } from "../services/hybrid_service.js";
import { requireAdmin } from "../utils/auth.js";
import { HttpError } from "../utils/errors.js";
import { toPage } from "../utils/pages.js";
import { check, idSchema, invoiceCreate, invoiceList, invoiceUpdate, paymentInput } from "../utils/schemas.js";

const router = Router();
router.use(requireAdmin);

async function getInvoice(invoiceId) {
  const [invoice] = toPage(await findInvoices({ invoice_id: invoiceId })).items;
  if (!invoice) throw new HttpError(404, "Invoice not found");
  return invoice;
}

/**
 * Lock one invoice until the transaction ends (FOR UPDATE), then add up its
 * payments. Two people who pay the same invoice at once have to wait for each
 * other, so an invoice can never be paid twice.
 */
async function lockInvoice(query, invoiceId) {
  const [invoice] = await query("SELECT * FROM invoices WHERE invoice_id = $1 FOR UPDATE", [invoiceId]);
  if (!invoice) throw new HttpError(404, "Invoice not found");
  const [paid] = await query(
    `SELECT COUNT(*)                                       AS payment_count,
            COALESCE(SUM(amount), 0)                       AS amount_paid,
            $2::numeric - COALESCE(SUM(amount), 0)         AS balance
     FROM payments
     WHERE invoice_id = $1`,
    [invoiceId, invoice.amount]
  );
  return { ...invoice, ...paid };
}

router.get("/", async (request, response) => {
  const { search, payment_status, limit, offset } = check(invoiceList, request.query);
  response.json(toPage(await findInvoices({ payment_status, pattern: toLikePattern(search), limit, offset })));
});

router.post("/", async (request, response) => {
  const data = check(invoiceCreate, request.body);
  await ensurePatient(data.patient_id);
  if (data.appointment_id) {
    const [appointment] = await query(
      "SELECT appointment_id FROM appointments WHERE appointment_id = $1 AND patient_id = $2",
      [data.appointment_id, data.patient_id]
    );
    if (!appointment) throw new HttpError(409, "The appointment belongs to another patient");
  }
  const [{ invoice_id }] = await query(
    `INSERT INTO invoices (patient_id, appointment_id, description, amount, issued_on, due_on)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING invoice_id`,
    [data.patient_id, data.appointment_id, data.description, data.amount, data.issued_on, data.due_on]
  );
  const invoice = await getInvoice(invoice_id);
  await logActivity(
    data.patient_id, request.user, "INVOICE_CREATED",
    `Invoice ${invoice.invoice_number} created`, { amount: data.amount }
  );
  response.status(201).json(invoice);
});

router.put("/:id", async (request, response) => {
  const id = check(idSchema, request.params.id);
  const data = check(invoiceUpdate, request.body);
  await transaction(async (query) => {
    const { amount_paid } = await lockInvoice(query, id);
    if (data.amount < amount_paid) {
      throw new HttpError(409, `The amount cannot be less than the ${amount_paid.toFixed(2)} already paid`);
    }
    await query(
      `UPDATE invoices
       SET description = $2, amount = $3, issued_on = $4, due_on = $5
       WHERE invoice_id = $1`,
      [id, data.description, data.amount, data.issued_on, data.due_on]
    );
  });
  response.json(await getInvoice(id));
});

router.post("/:id/payments", async (request, response) => {
  const id = check(idSchema, request.params.id);
  const data = check(paymentInput, request.body);
  await transaction(async (query) => {
    const { balance } = await lockInvoice(query, id);
    if (data.amount > balance) {
      throw new HttpError(409, `The payment is larger than the open balance of ${balance.toFixed(2)}`);
    }
    await query("INSERT INTO payments (invoice_id, amount, method) VALUES ($1, $2, $3)", [id, data.amount, data.method]);
  });
  const invoice = await getInvoice(id);
  await logActivity(
    invoice.patient_id, request.user, "PAYMENT_RECEIVED",
    `Payment received for invoice ${invoice.invoice_number}`, { amount: data.amount, method: data.method }
  );
  response.status(201).json(invoice);
});

/** Remove a payment that was entered by mistake. */
router.delete("/:id/payments/:paymentId", async (request, response) => {
  const id = check(idSchema, request.params.id);
  const paymentId = check(idSchema, request.params.paymentId);
  const invoiceBefore = await getInvoice(id);
  const [payment] = await query(
    "DELETE FROM payments WHERE payment_id = $1 AND invoice_id = $2 RETURNING amount", [paymentId, id]
  );
  if (!payment) throw new HttpError(404, "Payment not found");
  await logActivity(
    invoiceBefore.patient_id, request.user, "PAYMENT_DELETED",
    `Payment removed from invoice ${invoiceBefore.invoice_number}`, { amount: payment.amount }
  );
  response.json(await getInvoice(id));
});

/** Only an invoice without payments can be deleted. */
router.delete("/:id", async (request, response) => {
  const id = check(idSchema, request.params.id);
  await transaction(async (query) => {
    const { payment_count } = await lockInvoice(query, id);
    if (payment_count > 0) throw new HttpError(409, "An invoice with payments cannot be deleted");
    await query("DELETE FROM invoices WHERE invoice_id = $1", [id]);
  });
  response.status(204).end();
});

export default router;
