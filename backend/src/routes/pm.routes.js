
import express from "express";
import multer from "multer";
import pool from "../config/db.js";
import {
    authenticateToken,
    authorizeRoles
} from "../middleware/auth.middleware.js";

const router = express.Router();

// ==========================================
// SCREENSHOT UPLOAD CONFIGURATION
// ==========================================

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        files: 10,
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/gif"
        ];

        if (!allowedTypes.includes(file.mimetype)) {
            return cb(
                new Error("Only JPG, PNG, WEBP and GIF screenshots are allowed.")
            );
        }

        cb(null, true);
    }
});

router.use(authenticateToken, authorizeRoles("pm"));


// ==========================================
// PM DASHBOARD: ALL REGISTERED VENDORS
// ==========================================

router.get("/dashboard", async (req, res) => {
    try {

        const month = req.query.month || null;

        if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
            return res.status(400).json({
                message: "Please select a valid month."
            });
        }

        const result = await pool.query(
            `SELECT
        v.id AS vendor_user_id,
        v.full_name AS vendor_name,
        v.email AS vendor_email,
        (vp.user_id IS NOT NULL) AS profile_completed,
        i.id AS invoice_id,
        i.invoice_number,
        i.total_amount,
        i.status,
        i.submitted_at,
i.approved_at,
i.paid_at,
i.invoice_month,
COALESCE(
    (
        SELECT string_agg(DISTINCT u.full_name, ', ' ORDER BY u.full_name)
        FROM invoice_items ii
        CROSS JOIN LATERAL jsonb_array_elements_text(
            COALESCE(ii.assigned_pm_ids, '[]'::jsonb)
        ) AS pm_id
        JOIN users u ON u.id = pm_id::bigint
        WHERE ii.invoice_id = i.id
    ),
    i.kind_attn,
    '—'
) AS kind_attn

       FROM users v

       LEFT JOIN vendor_profiles vp
         ON vp.user_id = v.id

       LEFT JOIN invoices i
         ON i.vendor_user_id = v.id
        AND ($1::date IS NULL OR i.invoice_month = $1::date)

       WHERE v.role = 'vendor'

       ORDER BY
         v.full_name,
         i.created_at DESC NULLS LAST`,
            [month ? `${month}-01` : null]
        );

        const vendorMap = new Map();

        for (const row of result.rows) {
            if (!vendorMap.has(row.vendor_user_id)) {
                vendorMap.set(row.vendor_user_id, {
                    vendorId: row.vendor_user_id,
                    vendorName: row.vendor_name,
                    vendorEmail: row.vendor_email,
                    profileCompleted: row.profile_completed,
                    status: "not_submitted",
                    invoices: []
                });
            }

            const vendor = vendorMap.get(row.vendor_user_id);

            if (row.invoice_id) {
                vendor.invoices.push({
                    id: row.invoice_id,
                    invoiceNumber: row.invoice_number,
                    totalAmount: row.total_amount,
                    status: row.status,
                    submittedAt: row.submitted_at,
                    invoiceMonth: row.invoice_month,
                    kindAttn: row.kind_attn,
                    approvedAt: row.approved_at,
                    paidAt: row.paid_at,
                });
            }
        }

        for (const vendor of vendorMap.values()) {
            if (vendor.invoices.length > 0) {
                vendor.status = vendor.invoices[0].status;
            }
        }

        res.json({
            month,
            vendors: Array.from(vendorMap.values())
        });

    } catch (error) {
        console.error("PM dashboard error:", error.message);

        res.status(500).json({
            message: "Unable to load PM dashboard."
        });
    }
});


// ==========================================
// VIEW ANY INVOICE + COMMENTS + SCREENSHOTS
// ==========================================

router.get("/invoices/:id", async (req, res) => {
    try {

        const invoiceResult = await pool.query(
            `SELECT
    i.*,
    u.full_name AS vendor_name,
    u.email AS vendor_email,

    jsonb_build_object(
      'fullName', i.vendor_snapshot->>'fullName',
      'address', i.vendor_snapshot->>'address',
      'panNumber', i.vendor_snapshot->>'panNumber',
      'gstNumber', COALESCE(vp.gst_number, i.vendor_snapshot->>'gstNumber'),
      'accountHolderName', i.vendor_snapshot->>'accountHolderName',
      'bankName', i.vendor_snapshot->>'bankName',
      'bankAccountNumber', i.vendor_snapshot->>'bankAccountNumber',
      'ifscCode', i.vendor_snapshot->>'ifscCode',
      'bankBranch', i.vendor_snapshot->>'bankBranch',
      'bankCity', i.vendor_snapshot->>'bankCity',
      'accountType', i.vendor_snapshot->>'accountType',
      'signatureData',
        CASE
          WHEN vp.signature_data IS NOT NULL
           AND vp.signature_mime_type IS NOT NULL
          THEN
            'data:' || vp.signature_mime_type ||
            ';base64,' || encode(vp.signature_data, 'base64')
          ELSE ''
        END,
      'signatureFileName', vp.signature_file_name
    ) AS vendor_details

   FROM invoices i
   JOIN users u ON u.id = i.vendor_user_id
   LEFT JOIN vendor_profiles vp ON vp.user_id = u.id

   WHERE i.id = $1
     AND u.role = 'vendor'`,
            [req.params.id]
        );



        if (invoiceResult.rows.length === 0) {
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
         SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name)
         FROM jsonb_array_elements_text(
           COALESCE(ii.assigned_pm_ids, '[]'::jsonb)
         ) AS pm_id
         JOIN users u ON u.id = pm_id::bigint
       ),
       ''
     ) AS assigned_by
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
           ORDER BY c.created_at`,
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
            invoice: invoiceResult.rows[0],
            items: itemsResult.rows,
            comments
        });

    } catch (error) {
        console.error("PM invoice detail error:", error.message);

        res.status(500).json({
            message: "Unable to load invoice."
        });
    }
});



// ==========================================
// REQUEST ITEM-SPECIFIC CORRECTIONS + SCREENSHOTS
// ==========================================

router.post(
    "/invoices/:id/comments",
    upload.array("screenshots", 10),
    async (req, res) => {
        const message = req.body.message?.trim();
        const files = req.files || [];

        let itemIds = [];

        try {
            itemIds = JSON.parse(req.body.itemIds || "[]");
        } catch {
            return res.status(400).json({
                message: "Invalid item selection."
            });
        }

        if (!message) {
            return res.status(400).json({
                message: "Please enter a correction message."
            });
        }

        if (
            !Array.isArray(itemIds) ||
            itemIds.length === 0 ||
            itemIds.some(id => !/^\d+$/.test(String(id)))
        ) {
            return res.status(400).json({
                message: "Please select at least one valid invoice item for correction."
            });
        }

        itemIds = [...new Set(itemIds.map(String))];

        const client = await pool.connect();

        try {
            await client.query("BEGIN");

            const invoiceResult = await client.query(
                `SELECT id, vendor_user_id, status
                 FROM invoices
                 WHERE id = $1
                 FOR UPDATE`,
                [req.params.id]
            );

            const invoice = invoiceResult.rows[0];

            if (!invoice) {
                await client.query("ROLLBACK");

                return res.status(404).json({
                    message: "Invoice not found."
                });
            }

            if (
                !["submitted", "under_review", "resubmitted"].includes(invoice.status)
            ) {
                await client.query("ROLLBACK");

                return res.status(409).json({
                    message: "Corrections cannot be requested at this invoice stage."
                });
            }

            // Verify that every selected item belongs to this invoice
            // and has not already been approved.
            const selectedItemsResult = await client.query(
                `SELECT id, approved_at
                 FROM invoice_items
                 WHERE invoice_id = $1
                   AND id = ANY($2::bigint[])
                 FOR UPDATE`,
                [invoice.id, itemIds]
            );

            if (selectedItemsResult.rows.length !== itemIds.length) {
                await client.query("ROLLBACK");

                return res.status(400).json({
                    message: "One or more selected items do not belong to this invoice."
                });
            }

            if (selectedItemsResult.rows.some(item => item.approved_at)) {
                await client.query("ROLLBACK");

                return res.status(409).json({
                    message: "Already approved items cannot be sent for correction."
                });
            }

            // Create correction comment.
            const commentResult = await client.query(
                `INSERT INTO invoice_comments (
                    invoice_id,
                    author_user_id,
                    message,
                    comment_type
                )
                VALUES ($1, $2, $3, 'correction')
                RETURNING id`,
                [invoice.id, req.user.id, message]
            );

            const commentId = commentResult.rows[0].id;

            // Save screenshot attachments.
            for (const file of files) {
                await client.query(
                    `INSERT INTO invoice_comment_attachments (
                        comment_id,
                        file_name,
                        mime_type,
                        file_data
                    )
                    VALUES ($1, $2, $3, $4)`,
                    [
                        commentId,
                        file.originalname,
                        file.mimetype,
                        file.buffer
                    ]
                );
            }

            // Save only the selected item IDs for this correction round.
            await client.query(
                `UPDATE invoices
                 SET
                    status = 'correction_required',
                    correction_item_ids = $1::jsonb,
                    approved_at = NULL,
                    paid_at = NULL
                 WHERE id = $2`,
                [JSON.stringify(itemIds), invoice.id]
            );

            // Notify vendor.
            await client.query(
                `INSERT INTO notifications (
                    user_id,
                    title,
                    message,
                    notification_type,
                    related_user_id,
                    related_invoice_id
                )
                VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                    invoice.vendor_user_id,
                    "Invoice correction required",
                    message,
                    "invoice_correction",
                    req.user.id,
                    invoice.id
                ]
            );

            await client.query("COMMIT");

            res.json({
                message: "Correction request and screenshots sent successfully.",
                attachmentCount: files.length,
                correctionItemIds: itemIds
            });

        } catch (error) {
            await client.query("ROLLBACK");

            console.error("Correction request error:", error.message);

            res.status(500).json({
                message: "Unable to send correction request."
            });

        } finally {
            client.release();
        }
    }
);



// ==========================================
// APPROVE INDIVIDUAL INVOICE ITEM: ANY PM
// ==========================================

router.post("/invoices/:id/items/:itemId/approve", async (req, res) => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // Lock invoice so simultaneous approvals are handled safely.
        const invoiceResult = await client.query(
            `SELECT id, vendor_user_id, status
       FROM invoices
       WHERE id = $1
       FOR UPDATE`,
            [req.params.id]
        );

        const invoice = invoiceResult.rows[0];

        if (!invoice) {
            await client.query("ROLLBACK");
            return res.status(404).json({
                message: "Invoice not found."
            });
        }

        if (!["submitted", "resubmitted", "under_review"].includes(invoice.status)) {
            await client.query("ROLLBACK");
            return res.status(409).json({
                message: "This invoice cannot be approved at its current stage."
            });
        }

        // Check that this item belongs to the invoice.
        const itemResult = await client.query(
            `SELECT id, approved_at
       FROM invoice_items
       WHERE id = $1 AND invoice_id = $2
       FOR UPDATE`,
            [req.params.itemId, invoice.id]
        );

        const item = itemResult.rows[0];

        if (!item) {
            await client.query("ROLLBACK");
            return res.status(404).json({
                message: "Invoice item not found."
            });
        }

        if (item.approved_at) {
            await client.query("ROLLBACK");
            return res.status(409).json({
                message: "This item has already been approved."
            });
        }

        // Approve only this item.
        await client.query(
            `UPDATE invoice_items
       SET
         approved_at = NOW(),
         approved_by_user_id = $1
       WHERE id = $2 AND invoice_id = $3`,
            [req.user.id, item.id, invoice.id]
        );

        // Check whether every item is approved.
        const approvalResult = await client.query(
            `SELECT
         COUNT(*) AS total_items,
         COUNT(*) FILTER (WHERE approved_at IS NOT NULL) AS approved_items
       FROM invoice_items
       WHERE invoice_id = $1`,
            [invoice.id]
        );

        const totalItems = Number(approvalResult.rows[0].total_items);
        const approvedItems = Number(approvalResult.rows[0].approved_items);

        let invoiceApproved = false;

        // Automatically approve invoice when all items are approved.

        let invoiceForwarded = false;
        let finalInvoiceStatus = invoice.status;

        // Automatically forward invoice when all items are approved.
        if (totalItems > 0 && totalItems === approvedItems) {
            await client.query(
                `UPDATE invoices
         SET
           status = 'forwarded_to_accounts',
           approved_at = NOW()
         WHERE id = $1`,
                [invoice.id]
            );

            // Notify vendor.
            await client.query(
                `INSERT INTO notifications (
          user_id,
          title,
          message,
          notification_type,
          related_user_id,
          related_invoice_id
        )
        VALUES ($1, $2, $3, $4, $5, $6)`,
                [
                    invoice.vendor_user_id,
                    "Invoice approved and forwarded",
                    "All items have been approved. Your invoice has been automatically forwarded to the Accounts team.",
                    "invoice_approved",
                    req.user.id,
                    invoice.id
                ]
            );

            // Notify all active Accounts users.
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
            'New invoice forwarded by PM',
            'All items have been approved. The vendor invoice is ready for payment processing.',
            'invoice_forwarded',
            $1,
            $2
        FROM users
        WHERE role = 'accounts'
          AND is_active = TRUE`,
                [req.user.id, invoice.id]
            );

            invoiceForwarded = true;
            finalInvoiceStatus = "forwarded_to_accounts";
        }


        await client.query("COMMIT");

        res.json({
            message: invoiceForwarded
                ? "Item approved. All items are approved and the invoice has been automatically forwarded to Accounts."
                : "Item approved successfully.",
            itemId: item.id,
            approvedItems,
            totalItems,
            invoiceStatus: finalInvoiceStatus
        });

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Item approval error:", error.message);

        res.status(500).json({
            message: "Unable to approve invoice item."
        });

    } finally {
        client.release();
    }
});


// ==========================================
// FORWARD APPROVED INVOICE TO ACCOUNTS
// ==========================================

router.post("/invoices/:id/forward", async (req, res) => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const result = await client.query(
            `SELECT id, status
       FROM invoices
       WHERE id = $1
       FOR UPDATE`,
            [req.params.id]
        );

        const invoice = result.rows[0];

        if (!invoice) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                message: "Invoice not found."
            });
        }

        if (invoice.status !== "approved") {
            await client.query("ROLLBACK");

            return res.status(409).json({
                message: "Only approved invoices can be forwarded."
            });
        }

        await client.query(
            `UPDATE invoices
       SET status = 'forwarded_to_accounts'
       WHERE id = $1`,
            [invoice.id]
        );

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
        'Invoice forwarded by PM',
        'A Project Manager has forwarded an approved vendor invoice to Accounts.',
        'invoice_forwarded',
        $1,
        $2
      FROM users
      WHERE role = 'accounts'
        AND is_active = TRUE`,
            [req.user.id, invoice.id]
        );

        await client.query("COMMIT");

        res.json({
            message: "Invoice forwarded to Accounts successfully."
        });

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Forwarding error:", error.message);

        res.status(500).json({
            message: "Unable to forward invoice."
        });

    } finally {
        client.release();
    }
});


// ==========================================
// MULTER ERROR HANDLER
// ==========================================

router.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
            return res.status(400).json({
                message: "Each screenshot must be 5 MB or smaller."
            });
        }

        if (error.code === "LIMIT_FILE_COUNT") {
            return res.status(400).json({
                message: "Maximum 10 screenshots are allowed."
            });
        }

        return res.status(400).json({
            message: "Screenshot upload limit exceeded."
        });
    }

    if (error) {
        return res.status(400).json({
            message: error.message || "Screenshot upload failed."
        });
    }

    next();
});

export default router;
