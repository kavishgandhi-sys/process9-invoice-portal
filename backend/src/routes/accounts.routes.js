
import express from "express";
import pool from "../config/db.js";
import {
    authenticateToken,
    authorizeRoles
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(authenticateToken, authorizeRoles("accounts"));

// 1. Accounts Dashboard
router.get("/dashboard", async (req, res) => {
    try {
        const { month } = req.query;

        const result = await pool.query(
            `SELECT
        i.id,
        i.invoice_number,
        i.invoice_month,
        i.invoice_date,
        i.total_amount,
        i.status,
        i.submitted_at,
i.approved_at,
i.paid_at,
i.payment_date,
i.payment_reference,
        i.tds_amount,
        i.net_paid_amount,
        u.full_name AS vendor_name,
        u.email AS vendor_email
      FROM invoices i
      JOIN users u ON u.id = i.vendor_user_id
      WHERE i.status IN ('forwarded_to_accounts', 'paid')
      AND ($1::date IS NULL OR i.invoice_month = $1::date)
      ORDER BY i.created_at DESC`,
            [month ? `${month}-01` : null]
        );

        res.json({ invoices: result.rows });

    } catch (error) {
        console.error("Accounts dashboard error:", error);
        res.status(500).json({ message: "Server error" });
    }
});


// 2. Invoice Details
router.get("/invoices/:id", async (req, res) => {
    try {

        const invoiceResult = await pool.query(
            `SELECT
        i.*,
        u.full_name AS vendor_name,
        u.email AS vendor_email,
        vp.pan_number,
        vp.gst_number AS vendor_gst_number,
        vp.address AS vendor_address,
        vp.account_holder_name,
        vp.bank_name,
        vp.bank_account_number,
        vp.ifsc_code,
        vp.bank_branch,
        vp.bank_city,
        vp.account_type,

        CASE
            WHEN vp.signature_data IS NOT NULL
             AND vp.signature_mime_type IS NOT NULL
            THEN
                'data:' || vp.signature_mime_type ||
                ';base64,' || encode(vp.signature_data, 'base64')
            ELSE NULL
        END AS vendor_signature,

        vp.signature_file_name AS vendor_signature_file_name

      FROM invoices i
      JOIN users u ON u.id = i.vendor_user_id
      LEFT JOIN vendor_profiles vp ON vp.user_id = u.id
      WHERE i.id = $1
      AND i.status IN ('forwarded_to_accounts', 'paid')`,
            [req.params.id]
        );


        if (!invoiceResult.rows.length) {
            return res.status(404).json({
                message: "Invoice not found"
            });
        }

        const itemsResult = await pool.query(
            `SELECT *
       FROM invoice_items
       WHERE invoice_id = $1
       ORDER BY line_number`,
            [req.params.id]
        );

        const commentsResult = await pool.query(
            `SELECT
        c.*,
        u.full_name AS author_name,
        u.role AS author_role
       FROM invoice_comments c
       JOIN users u ON u.id = c.author_user_id
       WHERE c.invoice_id = $1
       ORDER BY c.created_at ASC`,
            [req.params.id]
        );

        res.json({
            invoice: invoiceResult.rows[0],
            items: itemsResult.rows,
            comments: commentsResult.rows
        });

    } catch (error) {
        console.error("Accounts invoice details error:", error);
        res.status(500).json({ message: "Server error" });
    }
});


// 3. Update Payment
router.put("/invoices/:id/payment", async (req, res) => {
    const client = await pool.connect();

    try {
        const {
            paymentDate,
            paymentReference,
            paymentMode,
            tdsAmount,
            accountsNote
        } = req.body;

        if (!paymentDate || !paymentMode || tdsAmount === undefined) {
            return res.status(400).json({
                message: "Payment date, mode and TDS amount are required"
            });
        }

        const tds = Number(tdsAmount);

        if (!Number.isFinite(tds) || tds < 0) {
            return res.status(400).json({
                message: "Invalid TDS amount"
            });
        }

        await client.query("BEGIN");

        const invoiceResult = await client.query(
            `SELECT id, vendor_user_id, total_amount, status
       FROM invoices
       WHERE id = $1
       FOR UPDATE`,
            [req.params.id]
        );

        if (!invoiceResult.rows.length) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Invoice not found"
            });
        }

        const invoice = invoiceResult.rows[0];

        if (invoice.status !== "forwarded_to_accounts") {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "Only forwarded invoices can be marked paid"
            });
        }

        const total = Number(invoice.total_amount);

        if (tds > total) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                message: "TDS cannot exceed invoice amount"
            });
        }

        const netPaid = total - tds;

        await client.query(
            `UPDATE invoices
       SET payment_date = $1,
           payment_reference = $2,
           payment_mode = $3,
           tds_amount = $4,
           net_paid_amount = $5,
           accounts_note = $6,
           paid_by_user_id = $7,
           paid_at = NOW(),
           status = 'paid'
       WHERE id = $8`,
            [
                paymentDate,
                paymentReference || null,
                paymentMode,
                tds,
                netPaid,
                accountsNote || null,
                req.user.id,
                invoice.id
            ]
        );

        await client.query(
            `INSERT INTO notifications
       (user_id, title, message, notification_type, related_invoice_id)
       VALUES ($1, $2, $3, $4, $5)`,
            [
                invoice.vendor_user_id,
                "Payment Updated",
                `Your invoice payment has been marked as paid. Net paid amount: Rs. ${netPaid}`,
                "payment",
                invoice.id
            ]
        );

        await client.query("COMMIT");

        res.json({
            message: "Payment updated successfully",
            netPaidAmount: netPaid
        });

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Payment update error:", error);

        res.status(500).json({
            message: "Server error"
        });

    } finally {
        client.release();
    }
});


// 4. Bulk Mark Selected Invoices as Paid

// 4. Bulk Mark Selected Invoices as Paid
router.post("/invoices/bulk-mark-paid", async (req, res) => {
    const client = await pool.connect();

    try {
        const { invoiceIds } = req.body;

        if (
            !Array.isArray(invoiceIds) ||
            invoiceIds.length === 0 ||
            invoiceIds.some(
                id => !Number.isInteger(Number(id)) || Number(id) <= 0
            )
        ) {
            return res.status(400).json({
                message: "Please provide valid invoice IDs."
            });
        }

        const uniqueIds = [...new Set(invoiceIds.map(Number))];

        await client.query("BEGIN");

        const result = await client.query(
            `SELECT id, vendor_user_id, invoice_number, total_amount
             FROM invoices
             WHERE id = ANY($1::bigint[])
               AND status = 'forwarded_to_accounts'
             FOR UPDATE`,
            [uniqueIds]
        );

        const eligibleInvoices = result.rows;

        for (const invoice of eligibleInvoices) {
            await client.query(
                `UPDATE invoices
                 SET payment_date = COALESCE(payment_date, CURRENT_DATE),
                     payment_mode = COALESCE(
                         NULLIF(TRIM(payment_mode), ''),
                         'NEFT'
                     ),
                     tds_amount = COALESCE(
                         NULLIF(tds_amount, 0),
                         ROUND(total_amount * 0.02, 2)
                     ),
                     net_paid_amount = total_amount - COALESCE(
                         NULLIF(tds_amount, 0),
                         ROUND(total_amount * 0.02, 2)
                     ),
                     paid_by_user_id = $1,
                     paid_at = NOW(),
                     status = 'paid'
                 WHERE id = $2`,
                [req.user.id, invoice.id]
            );

            await client.query(
                `INSERT INTO notifications
                 (user_id, title, message, notification_type, related_invoice_id)
                 VALUES ($1, $2, $3, $4, $5)`,
                [
                    invoice.vendor_user_id,
                    "Payment Updated",
                    `Your invoice ${invoice.invoice_number} has been marked as paid.`,
                    "payment",
                    invoice.id
                ]
            );
        }

        await client.query("COMMIT");

        res.json({
            message: "Bulk payment processing completed.",
            paidCount: eligibleInvoices.length,
            skippedCount: uniqueIds.length - eligibleInvoices.length
        });

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Bulk payment error:", error);

        res.status(500).json({
            message: "Unable to process bulk payments."
        });

    } finally {
        client.release();
    }
});



export default router;
