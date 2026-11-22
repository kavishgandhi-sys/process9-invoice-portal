
import express from "express";
import pool from "../config/db.js";
import {
  authenticateToken,
  authorizeRoles
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(authenticateToken, authorizeRoles("vendor"));

const BILL_TO = {
  name: "Process Nine Technologies Pvt. Ltd.",
  address:
    "Tower-B, UNITECH CYBER PARK, 1403, Sector 39, Gurugram, Haryana 122003"
};

function roundMoney(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}


// CREATE AND SUBMIT INVOICE
router.post("/", async (req, res) => {
  const { invoiceMonth, kindAttn, terms, items } = req.body;

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(invoiceMonth || "")) {
    return res.status(400).json({
      message: "Please select a valid invoice month."
    });
  }

  if (!kindAttn?.trim()) {
    return res.status(400).json({
      message: "Please enter who assigned this project."
    });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      message: "Add at least one invoice item."
    });
  }

  const cleanItems = [];

  for (const [index, item] of items.entries()) {
    if (
      typeof item.projectName !== "string" ||
      typeof item.taskName !== "string" ||
      typeof item.description !== "string" ||
      !item.projectName.trim() ||
      !item.taskName.trim() ||
      !item.description.trim() ||
      !isValidDate(item.workDate)
    ) {
      return res.status(400).json({
        message: `Please complete all details in line ${index + 1}.`
      });
    }

    const unitPrice = Number(item.unitPrice);
    const quantityWords = Number(item.quantityWords);

    if (
      !Number.isFinite(unitPrice) ||
      unitPrice < 0 ||
      !Number.isInteger(quantityWords) ||
      quantityWords <= 0
    ) {
      return res.status(400).json({
        message: `Invalid unit price or word count in line ${index + 1}.`
      });
    }

    cleanItems.push({
      projectName: item.projectName.trim(),
      taskName: item.taskName.trim(),
      description: item.description.trim(),
      workDate: item.workDate,
      unitPrice,
      quantityWords,
      lineTotal: roundMoney(unitPrice * quantityWords)
    });
  }

  const totalAmount = roundMoney(
    cleanItems.reduce((sum, item) => sum + item.lineTotal, 0)
  );

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Fetch vendor profile only. No PM assignment is needed.
    const vendorResult = await client.query(
      `SELECT
        u.full_name,
        u.email,
        vp.vendor_type,
        vp.organization_type,
        vp.address,
        vp.pan_number,
        vp.account_holder_name,
        vp.bank_name,
        vp.bank_account_number,
        vp.ifsc_code,
        vp.bank_branch,
        vp.bank_city,
        vp.account_type
       FROM users u
       JOIN vendor_profiles vp ON vp.user_id = u.id
       WHERE u.id = $1`,
      [req.user.id]
    );

    if (vendorResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Please complete your Vendor Profile first."
      });
    }

    const vendor = vendorResult.rows[0];

    // Snapshot keeps the vendor details used at submission time.
    const vendorSnapshot = {
      fullName: vendor.full_name,
      email: vendor.email,
      vendorType: vendor.vendor_type,
      organizationType: vendor.organization_type,
      address: vendor.address,
      panNumber: vendor.pan_number,
      accountHolderName: vendor.account_holder_name,
      bankName: vendor.bank_name,
      bankAccountNumber: vendor.bank_account_number,
      ifscCode: vendor.ifsc_code,
      bankBranch: vendor.bank_branch,
      bankCity: vendor.bank_city,
      accountType: vendor.account_type
    };

    // Store the name entered by the vendor in Kind Attn.
    const invoiceResult = await client.query(
      `INSERT INTO invoices (
        vendor_user_id,
        invoice_month,
        kind_attn,
        bill_to_name,
        bill_to_address,
        vendor_snapshot,
        terms,
        total_amount,
        status,
        submitted_at
      )
      VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,'submitted',NOW())
      RETURNING id`,
      [
        req.user.id,
        `${invoiceMonth}-01`,
        kindAttn.trim(),
        BILL_TO.name,
        BILL_TO.address,
        JSON.stringify(vendorSnapshot),
        terms?.trim() || "",
        totalAmount
      ]
    );

    const invoiceId = invoiceResult.rows[0].id;

    const invoiceNumber =
      `P9-${invoiceMonth.replace("-", "")}-` +
      String(invoiceId).padStart(5, "0");

    await client.query(
      `UPDATE invoices
       SET invoice_number = $1
       WHERE id = $2`,
      [invoiceNumber, invoiceId]
    );

    // Save all line items.
    for (const [index, item] of cleanItems.entries()) {
      await client.query(
        `INSERT INTO invoice_items (
          invoice_id,
          line_number,
          project_name,
          task_name,
          description,
          work_date,
          unit_price,
          quantity_words,
          line_total
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          invoiceId,
          index + 1,
          item.projectName,
          item.taskName,
          item.description,
          item.workDate,
          item.unitPrice,
          item.quantityWords,
          item.lineTotal
        ]
      );
    }

    // Notify every active PM.
    await client.query(
      `INSERT INTO notifications (
        user_id,
        title,
        message,
        notification_type,
        related_user_id,
        related_invoice_id
      )
      SELECT
        id,
        'New vendor invoice submitted',
        $3,
        'invoice_submitted',
        $1,
        $2
      FROM users
      WHERE role = 'pm'
        AND is_active = TRUE`,
      [
        req.user.id,
        invoiceId,
        `${vendor.full_name} submitted invoice ${invoiceNumber}.`
      ]
    );

    await client.query("COMMIT");

    res.status(201).json({
      message: "Invoice submitted successfully.",
      invoice: {
        id: invoiceId,
        invoiceNumber,
        invoiceMonth,
        totalAmount,
        status: "submitted"
      }
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Invoice submission error:", error.message);

    res.status(500).json({
      message: "Unable to submit invoice."
    });

  } finally {
    client.release();
  }
});


// GET ALL INVOICES OF LOGGED-IN VENDOR
router.get("/", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
        id,
        invoice_number AS "invoiceNumber",
        invoice_month AS "invoiceMonth",
        invoice_date AS "invoiceDate",
        total_amount AS "totalAmount",
        status,
        created_at AS "createdAt",
        submitted_at AS "submittedAt",
        approved_at AS "approvedAt",
        paid_at AS "paidAt"
       FROM invoices
       WHERE vendor_user_id = $1
       ORDER BY created_at DESC`,
      [req.user.id]
    );

    res.json({ invoices: result.rows });

  } catch (error) {
    console.error("Invoice list error:", error.message);

    res.status(500).json({
      message: "Unable to fetch invoices."
    });
  }
});


// ==========================================
// VENDOR RESUBMITS CORRECTED INVOICE
// ==========================================

router.put("/:id/resubmit", async (req, res) => {
  const { kindAttn, terms, items } = req.body;

  if (!kindAttn?.trim()) {
    return res.status(400).json({
      message: "Project Assigned By / Kind Attn is required."
    });
  }

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      message: "At least one invoice item is required."
    });
  }

  const cleanItems = [];

  for (const [index, item] of items.entries()) {
    if (
      typeof item.projectName !== "string" ||
      typeof item.taskName !== "string" ||
      typeof item.description !== "string" ||
      !item.projectName.trim() ||
      !item.taskName.trim() ||
      !item.description.trim() ||
      !isValidDate(item.workDate)
    ) {
      return res.status(400).json({
        message: `Please complete all details in line ${index + 1}.`
      });
    }

    const unitPrice = Number(item.unitPrice);
    const quantityWords = Number(item.quantityWords);

    if (
      !Number.isFinite(unitPrice) ||
      unitPrice < 0 ||
      !Number.isInteger(quantityWords) ||
      quantityWords <= 0
    ) {
      return res.status(400).json({
        message: `Invalid unit price or word count in line ${index + 1}.`
      });
    }

    cleanItems.push({
      projectName: item.projectName.trim(),
      taskName: item.taskName.trim(),
      description: item.description.trim(),
      workDate: item.workDate,
      unitPrice,
      quantityWords,
      lineTotal: roundMoney(unitPrice * quantityWords)
    });
  }

  const totalAmount = roundMoney(
    cleanItems.reduce((sum, item) => sum + item.lineTotal, 0)
  );

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Only the vendor who owns this invoice can resubmit it.
    const invoiceResult = await client.query(
      `SELECT id, invoice_number, status
       FROM invoices
       WHERE id = $1
         AND vendor_user_id = $2
       FOR UPDATE`,
      [req.params.id, req.user.id]
    );

    const invoice = invoiceResult.rows[0];

    if (!invoice) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Invoice not found."
      });
    }

    if (invoice.status !== "correction_required") {
      await client.query("ROLLBACK");

      return res.status(409).json({
        message: "This invoice is not awaiting corrections."
      });
    }

    // Update the same invoice. Invoice number is not changed.
    // Reset previous approval and payment timestamps on resubmission.
    await client.query(
      `UPDATE invoices
       SET
         kind_attn = $1,
         terms = $2,
         total_amount = $3,
         status = 'resubmitted',
         submitted_at = NOW(),
         approved_at = NULL,
         paid_at = NULL
       WHERE id = $4`,
      [
        kindAttn.trim(),
        terms?.trim() || "",
        totalAmount,
        invoice.id
      ]
    );

    // Replace the old line items with corrected line items.
    await client.query(
      "DELETE FROM invoice_items WHERE invoice_id = $1",
      [invoice.id]
    );

    for (const [index, item] of cleanItems.entries()) {
      await client.query(
        `INSERT INTO invoice_items (
          invoice_id,
          line_number,
          project_name,
          task_name,
          description,
          work_date,
          unit_price,
          quantity_words,
          line_total
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          invoice.id,
          index + 1,
          item.projectName,
          item.taskName,
          item.description,
          item.workDate,
          item.unitPrice,
          item.quantityWords,
          item.lineTotal
        ]
      );
    }

    // Record the resubmission in invoice history.
    await client.query(
      `INSERT INTO invoice_comments (
        invoice_id,
        author_user_id,
        message,
        comment_type
      )
      VALUES ($1, $2, $3, 'system')`,
      [
        invoice.id,
        req.user.id,
        "Vendor corrected and resubmitted this invoice."
      ]
    );

    // Notify every active PM.
    const vendorResult = await client.query(
      "SELECT full_name FROM users WHERE id = $1",
      [req.user.id]
    );

    const vendorName = vendorResult.rows[0]?.full_name || "Vendor";

    await client.query(
      `INSERT INTO notifications (
        user_id,
        title,
        message,
        notification_type,
        related_user_id,
        related_invoice_id
      )
      SELECT
        id,
        'Invoice resubmitted',
        $1,
        'invoice_resubmitted',
        $2,
        $3
      FROM users
      WHERE role = 'pm'
        AND is_active = TRUE`,
      [
        `${vendorName} resubmitted invoice ${invoice.invoice_number} after corrections.`,
        req.user.id,
        invoice.id
      ]
    );

    await client.query("COMMIT");

    res.json({
      message: "Invoice corrected and resubmitted successfully.",
      invoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoice_number,
        totalAmount,
        status: "resubmitted"
      }
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Invoice resubmission error:", error.message);

    res.status(500).json({
      message: "Unable to resubmit corrected invoice."
    });

  } finally {
    client.release();
  }
});


// GET SINGLE INVOICE WITH LINE ITEMS, COMMENTS AND SCREENSHOTS
router.get("/:id", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT *
       FROM invoices
       WHERE id = $1
         AND vendor_user_id = $2`,
      [req.params.id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        message: "Invoice not found."
      });
    }

    const [itemsResult, commentsResult, attachmentsResult] =
      await Promise.all([
        pool.query(
          `SELECT *
           FROM invoice_items
           WHERE invoice_id = $1
           ORDER BY line_number`,
          [req.params.id]
        ),

        pool.query(
          `SELECT
            c.id,
            c.message,
            c.comment_type,
            c.created_at,
            u.full_name AS author_name,
            u.role AS author_role
           FROM invoice_comments c
           JOIN users u ON u.id = c.author_user_id
           WHERE c.invoice_id = $1
           ORDER BY c.created_at ASC`,
          [req.params.id]
        ),

        pool.query(
          `SELECT
            a.id,
            a.comment_id,
            a.file_name,
            a.mime_type,
            encode(a.file_data, 'base64') AS file_data
           FROM invoice_comment_attachments a
           JOIN invoice_comments c ON c.id = a.comment_id
           WHERE c.invoice_id = $1
           ORDER BY a.id`,
          [req.params.id]
        )
      ]);

    // Group screenshots by their respective comment.
    const attachmentsByComment = {};

    for (const attachment of attachmentsResult.rows) {
      if (!attachmentsByComment[attachment.comment_id]) {
        attachmentsByComment[attachment.comment_id] = [];
      }

      attachmentsByComment[attachment.comment_id].push(attachment);
    }

    // Attach screenshots to comments.
    const comments = commentsResult.rows.map(comment => ({
      ...comment,
      attachments: attachmentsByComment[comment.id] || []
    }));

    res.json({
      invoice: result.rows[0],
      items: itemsResult.rows,
      comments
    });

  } catch (error) {
    console.error("Invoice detail error:", error.message);

    res.status(500).json({
      message: "Unable to fetch invoice."
    });
  }
});


export default router;
