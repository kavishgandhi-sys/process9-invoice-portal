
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

function isValidInvoiceId(id) {
  return /^\d+$/.test(String(id || ""));
}

// Validate and clean invoice items.
function cleanInvoiceItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      error: "Add at least one invoice item."
    };
  }

  const cleanItems = [];

  for (const [index, item] of items.entries()) {
    if (
      typeof item.projectName !== "string" ||
      typeof item.taskName !== "string" ||
      !item.projectName.trim() ||
      !item.taskName.trim()
    ) {
      return {
        error: `Please complete Project Name and Task Name in line ${index + 1}.`
      };
    }

    if (
      typeof item.sourceLanguage !== "string" ||
      typeof item.targetLanguage !== "string" ||
      !item.sourceLanguage.trim() ||
      !item.targetLanguage.trim()
    ) {
      return {
        error: `Please enter Source Language and Target Language in line ${index + 1}.`
      };
    }

    if (
      item.assignedPmIds !== undefined &&
      !Array.isArray(item.assignedPmIds)
    ) {
      return {
        error: `Invalid PM selection in line ${index + 1}.`
      };
    }

    const assignedPmIds = [
      ...new Set(
        (item.assignedPmIds || []).map(id => String(id).trim())
      )
    ];

    if (assignedPmIds.some(id => !id)) {
      return {
        error: `Invalid PM selection in line ${index + 1}.`
      };
    }

    const unitPrice = Number(item.unitPrice);
    const quantityWords = Number(item.quantityWords);

    if (
      !Number.isFinite(unitPrice) ||
      unitPrice < 0 ||
      !Number.isInteger(quantityWords) ||
      quantityWords <= 0
    ) {
      return {
        error: `Invalid unit price or word count in line ${index + 1}.`
      };
    }

    cleanItems.push({
      projectName: item.projectName.trim(),
      taskName: item.taskName.trim(),
      sourceLanguage: item.sourceLanguage.trim(),
      targetLanguage: item.targetLanguage.trim(),
      assignedPmIds,
      unitPrice,
      quantityWords,
      lineTotal: roundMoney(unitPrice * quantityWords)
    });
  }

  return { cleanItems };
}

// Validate selected PM accounts.
async function validateAssignedPMs(client, cleanItems) {
  const allPmIds = [
    ...new Set(cleanItems.flatMap(item => item.assignedPmIds))
  ];

  if (allPmIds.length === 0) {
    return true;
  }

  const pmResult = await client.query(
    `SELECT id::text AS id
     FROM users
     WHERE role = 'pm'
       AND is_active = TRUE
       AND id::text = ANY($1::text[])`,
    [allPmIds]
  );

  return pmResult.rows.length === allPmIds.length;
}

// Save invoice items including languages and PM assignments.
async function insertInvoiceItems(client, invoiceId, cleanItems) {
  for (const [index, item] of cleanItems.entries()) {
    await client.query(
      `INSERT INTO invoice_items (
        invoice_id,
        line_number,
        project_name,
        task_name,
        description,
        work_date,
        source_language,
        target_language,
        unit_price,
        quantity_words,
        line_total,
        assigned_pm_ids
      )
      VALUES (
        $1,$2,$3,$4,NULL,NULL,$5,$6,$7,$8,$9,$10::jsonb
      )`,
      [
        invoiceId,
        index + 1,
        item.projectName,
        item.taskName,
        item.sourceLanguage,
        item.targetLanguage,
        item.unitPrice,
        item.quantityWords,
        item.lineTotal,
        JSON.stringify(item.assignedPmIds)
      ]
    );
  }
}


// ==========================================
// CREATE AND SUBMIT INVOICE
// ==========================================

router.post("/", async (req, res) => {
  const { invoiceMonth, terms, items } = req.body;

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(invoiceMonth || "")) {
    return res.status(400).json({
      message: "Please select a valid invoice month."
    });
  }

  const { cleanItems, error } = cleanInvoiceItems(items);

  if (error) {
    return res.status(400).json({ message: error });
  }

  const totalAmount = roundMoney(
    cleanItems.reduce((sum, item) => sum + item.lineTotal, 0)
  );

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const validPMs = await validateAssignedPMs(client, cleanItems);

    if (!validPMs) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "One or more selected PMs are invalid or inactive."
      });
    }

    const vendorResult = await client.query(
  `SELECT
    u.full_name,
    u.email,
    vp.vendor_type,
    vp.organization_type,
    vp.address,
    vp.pan_number,
    vp.gst_number,
    vp.account_holder_name,
    vp.bank_name,
    vp.bank_account_number,
    vp.ifsc_code,
    vp.bank_branch,
    vp.bank_city,
    vp.account_type,
    vp.signature_file_name,
    vp.signature_mime_type,
    REPLACE(ENCODE(vp.signature_data, 'base64'), E'\\n', '') AS signature_base64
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

    if (!vendor.signature_base64 || !vendor.signature_mime_type) {
  await client.query("ROLLBACK");

  return res.status(400).json({
    message: "Please upload your signature in Vendor Profile before submitting an invoice."
  });
}

    const vendorSnapshot = {
  fullName: vendor.full_name,
  email: vendor.email,
  vendorType: vendor.vendor_type,
  organizationType: vendor.organization_type,
  address: vendor.address,
  panNumber: vendor.pan_number,
  gstNumber: vendor.gst_number,

  accountHolderName: vendor.account_holder_name,
  bankName: vendor.bank_name,
  bankAccountNumber: vendor.bank_account_number,
  ifscCode: vendor.ifsc_code,
  bankBranch: vendor.bank_branch,
  bankCity: vendor.bank_city,
  accountType: vendor.account_type,

  signatureData: `data:${vendor.signature_mime_type};base64,${vendor.signature_base64}`,
  signatureFileName: vendor.signature_file_name
};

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
        "",
        BILL_TO.name,
        BILL_TO.address,
        JSON.stringify(vendorSnapshot),
        typeof terms === "string" ? terms.trim() : "",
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

    await insertInvoiceItems(client, invoiceId, cleanItems);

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


// ==========================================
// GET ALL INVOICES OF LOGGED-IN VENDOR
// ==========================================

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

// ==========================================
// VENDOR RESUBMITS ONLY CORRECTED ITEMS
// ==========================================

router.put("/:id/resubmit", async (req, res) => {
  if (!isValidInvoiceId(req.params.id)) {
  return res.status(400).json({
    message: "Invalid invoice ID."
  });
}
  const { terms, items } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      message: "No corrected items were submitted."
    });
  }

  const cleanItems = [];

  for (const [index, item] of items.entries()) {
    if (
      !/^\d+$/.test(String(item.id || "")) ||
      typeof item.projectName !== "string" ||
      typeof item.taskName !== "string" ||
      typeof item.sourceLanguage !== "string" ||
      typeof item.targetLanguage !== "string" ||
      !item.projectName.trim() ||
      !item.taskName.trim() ||
      !item.sourceLanguage.trim() ||
      !item.targetLanguage.trim()
    ) {
      return res.status(400).json({
        message: `Please complete all valid details in corrected item ${index + 1}.`
      });
    }

    if (
      item.assignedPmIds !== undefined &&
      !Array.isArray(item.assignedPmIds)
    ) {
      return res.status(400).json({
        message: `Invalid PM selection in corrected item ${index + 1}.`
      });
    }

    const assignedPmIds = [
      ...new Set(
        (item.assignedPmIds || []).map(id => String(id).trim())
      )
    ];

    if (assignedPmIds.some(id => !id)) {
      return res.status(400).json({
        message: `Invalid PM selection in corrected item ${index + 1}.`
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
        message: `Invalid unit price or word count in corrected item ${index + 1}.`
      });
    }

    cleanItems.push({
      id: String(item.id),
      projectName: item.projectName.trim(),
      taskName: item.taskName.trim(),
      sourceLanguage: item.sourceLanguage.trim(),
      targetLanguage: item.targetLanguage.trim(),
      assignedPmIds,
      unitPrice,
      quantityWords,
      lineTotal: roundMoney(unitPrice * quantityWords)
    });
  }

  const submittedIds = cleanItems.map(item => item.id);

  if (new Set(submittedIds).size !== submittedIds.length) {
    return res.status(400).json({
      message: "Duplicate invoice items were submitted."
    });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Lock invoice before processing this correction round.
    const invoiceResult = await client.query(
      `SELECT
          id,
          invoice_number,
          status,
          correction_item_ids,
          terms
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

    let correctionIds = invoice.correction_item_ids || [];

    if (typeof correctionIds === "string") {
      correctionIds = JSON.parse(correctionIds);
    }

    correctionIds = correctionIds.map(String);

    if (
      correctionIds.length === 0 ||
      correctionIds.length !== submittedIds.length ||
      !correctionIds.every(id => submittedIds.includes(id))
    ) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "Please submit exactly the items requested for correction."
      });
    }

    // Validate selected PMs.
    const validPMs = await validateAssignedPMs(client, cleanItems);

    if (!validPMs) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "One or more selected PMs are invalid or inactive."
      });
    }

    // Verify that the selected items still exist and are unapproved.
    const existingItemsResult = await client.query(
      `SELECT id, approved_at
       FROM invoice_items
       WHERE invoice_id = $1
         AND id = ANY($2::bigint[])
       FOR UPDATE`,
      [invoice.id, correctionIds]
    );

    if (existingItemsResult.rows.length !== correctionIds.length) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        message: "One or more correction items could not be found."
      });
    }

    if (existingItemsResult.rows.some(item => item.approved_at)) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        message: "An item selected for correction has already been approved."
      });
    }

    // Update only the selected items.
    // Existing item IDs and line numbers are preserved.
    // Previously approved items are never touched.
    for (const item of cleanItems) {
      await client.query(
        `UPDATE invoice_items
         SET
            project_name = $1,
            task_name = $2,
            source_language = $3,
            target_language = $4,
            unit_price = $5,
            quantity_words = $6,
            line_total = $7,
            assigned_pm_ids = $8::jsonb,
            approved_at = NULL,
            approved_by_user_id = NULL
         WHERE id = $9
           AND invoice_id = $10`,
        [
          item.projectName,
          item.taskName,
          item.sourceLanguage,
          item.targetLanguage,
          item.unitPrice,
          item.quantityWords,
          item.lineTotal,
          JSON.stringify(item.assignedPmIds),
          item.id,
          invoice.id
        ]
      );
    }

    // Recalculate the full invoice total, including untouched items.
    const totalResult = await client.query(
      `SELECT COALESCE(SUM(line_total), 0) AS total_amount
       FROM invoice_items
       WHERE invoice_id = $1`,
      [invoice.id]
    );

    const totalAmount = roundMoney(
      Number(totalResult.rows[0].total_amount || 0)
    );

    await client.query(
      `UPDATE invoices
       SET
          terms = $1,
          total_amount = $2,
          status = 'resubmitted',
          submitted_at = NOW(),
          approved_at = NULL,
          paid_at = NULL,
          correction_item_ids = '[]'::jsonb
       WHERE id = $3`,
      [
        typeof terms === "string" ? terms.trim() : invoice.terms,
        totalAmount,
        invoice.id
      ]
    );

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
        "Vendor corrected and resubmitted the requested invoice items."
      ]
    );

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


// ==========================================
// GET SINGLE INVOICE WITH ITEMS, COMMENTS
// AND SCREENSHOTS
// ==========================================

router.get("/:id", async (req, res) => {
  if (!isValidInvoiceId(req.params.id)) {
  return res.status(400).json({
    message: "Invalid invoice ID."
  });
}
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
          `SELECT
             ii.*,
             COALESCE(
               (
                 SELECT jsonb_agg(
                   jsonb_build_object(
                     'id', u.id,
                     'name', u.full_name
                   )
                   ORDER BY u.full_name
                 )
                 FROM users u
                 WHERE u.id::text IN (
                   SELECT jsonb_array_elements_text(ii.assigned_pm_ids)
                 )
               ),
               '[]'::jsonb
             ) AS assigned_pms
           FROM invoice_items ii
           WHERE ii.invoice_id = $1
           ORDER BY ii.line_number`,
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

    const attachmentsByComment = {};

    for (const attachment of attachmentsResult.rows) {
      if (!attachmentsByComment[attachment.comment_id]) {
        attachmentsByComment[attachment.comment_id] = [];
      }

      attachmentsByComment[attachment.comment_id].push(attachment);
    }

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
