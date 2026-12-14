
import express from "express";
import multer from "multer";
import pool from "../config/db.js";
import {
  authenticateToken,
  authorizeRoles
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(authenticateToken, authorizeRoles("vendor"));

// ==========================================
// SIGNATURE UPLOAD CONFIGURATION
// ==========================================

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    if (!["image/png", "image/jpeg"].includes(file.mimetype)) {
      return cb(new Error("Only PNG and JPG signature images are allowed."));
    }

    cb(null, true);
  }
});

// Return upload errors as JSON
const uploadSignature = (req, res, next) => {
  upload.single("signature")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          message: "Signature image must not exceed 2 MB."
        });
      }

      return res.status(400).json({
        message: error.message
      });
    }

    if (error) {
      return res.status(400).json({
        message: error.message
      });
    }

    next();
  });
};

// Verify actual image content, not just extension/MIME
const validateSignatureImage = (file) => {
  if (!file) return true;

  const buffer = file.buffer;

  const isPNG =
    file.mimetype === "image/png" &&
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    );

  const isJPG =
    file.mimetype === "image/jpeg" &&
    buffer.length >= 3 &&
    buffer[0] === 0xFF &&
    buffer[1] === 0xD8 &&
    buffer[2] === 0xFF;

  return isPNG || isJPG;
};

// Convert database image into a previewable data URL
const getSignatureDataUrl = (buffer, mimeType) => {
  if (!buffer || !mimeType) return "";

  return `data:${mimeType};base64,${Buffer.from(buffer).toString("base64")}`;
};

// ==========================================
// GET VENDOR PROFILE
// ==========================================

router.get("/profile", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
        u.full_name AS "fullName",
        u.email,
        vp.user_id AS "profileUserId",
        vp.vendor_type AS "vendorType",
        vp.organization_type AS "organizationType",
        vp.address,
        vp.pan_number AS "panNumber",
        vp.gst_number AS "gstNumber",
        vp.account_holder_name AS "accountHolderName",
        vp.bank_name AS "bankName",
        vp.bank_account_number AS "bankAccountNumber",
        vp.ifsc_code AS "ifscCode",
        vp.bank_branch AS "bankBranch",
        vp.bank_city AS "bankCity",
        vp.account_type AS "accountType",
        vp.signature_data AS "signatureBytes",
        vp.signature_file_name AS "signatureFileName",
        vp.signature_mime_type AS "signatureMimeType",
        vp.languages AS languages,
        pm.full_name AS "assignedPmName"
       FROM users u
       LEFT JOIN vendor_profiles vp ON vp.user_id = u.id
       LEFT JOIN users pm
         ON pm.id = vp.assigned_pm_user_id
        AND pm.role = 'pm'
        AND pm.is_active = TRUE
       WHERE u.id = $1`,
      [req.user.id]
    );

    const row = result.rows[0];

    if (!row) {
      return res.status(404).json({
        message: "User not found."
      });
    }

    if (!row.profileUserId) {
      return res.json({
        fullName: row.fullName,
        email: row.email,
        profile: null
      });
    }

    const {
      profileUserId,
      fullName,
      email,
      signatureBytes,
      signatureMimeType,
      ...profile
    } = row;

    res.json({
      fullName,
      email,
      profile: {
        ...profile,
        signatureData: getSignatureDataUrl(
          signatureBytes,
          signatureMimeType
        )
      }
    });

  } catch (error) {
    console.error("Profile fetch error:", error.message);

    res.status(500).json({
      message: "Unable to fetch vendor profile."
    });
  }
});


// ==========================================
// GET ACTIVE PROJECT MANAGERS
// ==========================================

router.get("/pms", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name AS "fullName"
       FROM users
       WHERE role = 'pm'
         AND is_active = TRUE
       ORDER BY full_name ASC`
    );

    res.json({
      pms: result.rows
    });

  } catch (error) {
    console.error("PM list fetch error:", error.message);

    res.status(500).json({
      message: "Unable to fetch Project Managers."
    });
  }
});


// ==========================================
// CREATE OR UPDATE VENDOR PROFILE
// ==========================================

router.put("/profile", uploadSignature, async (req, res) => {
  const {
    fullName,
    vendorType,
    organizationType,
    address,
    panNumber,
    gstNumber,
    accountHolderName,
    bankName,
    bankAccountNumber,
    ifscCode,
    bankBranch,
    bankCity,
    accountType,
    languages
  } = req.body;

  const values = {
    fullName: fullName?.trim(),
    vendorType: vendorType?.trim(),
    organizationType,
    address: address?.trim(),
    panNumber: panNumber?.trim().toUpperCase(),
    gstNumber: organizationType === "company"
      ? (gstNumber || "").trim().toUpperCase()
      : "",
    accountHolderName: accountHolderName?.trim(),
    bankName: bankName?.trim(),
    bankAccountNumber: bankAccountNumber?.trim(),
    ifscCode: ifscCode?.trim().toUpperCase(),
    bankBranch: bankBranch?.trim(),
    bankCity: bankCity?.trim(),
    accountType: accountType?.trim(),
    languages: [
  ...new Set(
    (Array.isArray(languages)
      ? languages
      : JSON.parse(languages || "[]")
    )
      .map(language => String(language).trim())
      .filter(Boolean)
  )
],
  };

  const requiredFields = [
    values.fullName,
    values.vendorType,
    values.organizationType,
    values.address,
    values.panNumber,
    values.accountHolderName,
    values.bankName,
    values.bankAccountNumber,
    values.ifscCode,
    values.bankBranch,
    values.bankCity,
    values.accountType
  ];

  if (requiredFields.some(value => !value)) {
    return res.status(400).json({
      message: "Please complete all profile fields."
    });
  }

  if (!["individual", "company"].includes(values.organizationType)) {
    return res.status(400).json({
      message: "Invalid organization type."
    });
  }

  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(values.panNumber)) {
    return res.status(400).json({
      message: "Please enter a valid PAN number."
    });
  }

  if (
    values.gstNumber &&
    (
      values.organizationType !== "company" ||
      !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(values.gstNumber)
    )
  ) {
    return res.status(400).json({
      message: "Please enter a valid GST number."
    });
  }

  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(values.ifscCode)) {
    return res.status(400).json({
      message: "Please enter a valid IFSC code."
    });
  }

  if (!/^[0-9]{6,30}$/.test(values.bankAccountNumber)) {
    return res.status(400).json({
      message: "Please enter a valid bank account number."
    });
  }

  if (req.file && !validateSignatureImage(req.file)) {
    return res.status(400).json({
      message: "Invalid signature image. Please upload a valid PNG or JPG file."
    });
  }


  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const previousResult = await client.query(
      `SELECT
        u.full_name AS "fullName",
        u.email,
        vp.user_id AS "profileUserId",
        vp.vendor_type AS "vendorType",
        vp.organization_type AS "organizationType",
        vp.address,
        vp.pan_number AS "panNumber",
        vp.account_holder_name AS "accountHolderName",
        vp.bank_name AS "bankName",
        vp.bank_account_number AS "bankAccountNumber",
        vp.ifsc_code AS "ifscCode",
        vp.bank_branch AS "bankBranch",
        vp.gst_number AS "gstNumber",
        vp.languages,
        vp.bank_city AS "bankCity",
        vp.account_type AS "accountType",
        vp.signature_data AS "signatureBytes"
       FROM users u
       LEFT JOIN vendor_profiles vp ON vp.user_id = u.id
       WHERE u.id = $1
       FOR UPDATE OF u`,
      [req.user.id]
    );

    const previous = previousResult.rows[0];

    if (!previous) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        message: "Vendor account not found."
      });
    }

    // Signature is mandatory only if no signature exists already

if (!req.file && !previous.signatureBytes) {
  await client.query("ROLLBACK");

  return res.status(400).json({
    message: "Please upload your vendor signature before saving the profile."
  });
}

    const fields = Object.keys(values);
    const changedFields = [];

   if (!previous.profileUserId) {
    changedFields.push("profile_created");
} else {
    for (const field of fields) {
        const previousValue = previous[field] ?? "";
        const newValue = values[field] ?? "";

        const isDifferent =
            Array.isArray(previousValue) || Array.isArray(newValue)
                ? JSON.stringify(previousValue || []) !==
                  JSON.stringify(newValue || [])
                : previousValue !== newValue;

        if (isDifferent) {
            changedFields.push(field);
        }
    }
}

    if (req.file) {
      changedFields.push("signature");
    }

    await client.query(
      `UPDATE users
       SET full_name = $1, updated_at = NOW()
       WHERE id = $2`,
      [values.fullName, req.user.id]
    );

    const savedResult = await client.query(
      `INSERT INTO vendor_profiles (
        user_id,
        vendor_type,
        organization_type,
        address,
        pan_number,
        gst_number,
        account_holder_name,
        bank_name,
        bank_account_number,
        ifsc_code,
        bank_branch,
        bank_city,
        account_type,
        languages,
        signature_data,
        signature_file_name,
        signature_mime_type
      )
      VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17
      )

      ON CONFLICT (user_id)
      DO UPDATE SET
        vendor_type = EXCLUDED.vendor_type,
        organization_type = EXCLUDED.organization_type,
        address = EXCLUDED.address,
        pan_number = EXCLUDED.pan_number,
        gst_number = EXCLUDED.gst_number,
        account_holder_name = EXCLUDED.account_holder_name,
        bank_name = EXCLUDED.bank_name,
        bank_account_number = EXCLUDED.bank_account_number,
        ifsc_code = EXCLUDED.ifsc_code,
        bank_branch = EXCLUDED.bank_branch,
        languages = EXCLUDED.languages,
        bank_city = EXCLUDED.bank_city,
        account_type = EXCLUDED.account_type,
        signature_data = COALESCE(EXCLUDED.signature_data, vendor_profiles.signature_data),
        signature_file_name = COALESCE(EXCLUDED.signature_file_name, vendor_profiles.signature_file_name),
        signature_mime_type = COALESCE(EXCLUDED.signature_mime_type, vendor_profiles.signature_mime_type),
        updated_at = NOW()

      RETURNING
        vendor_type AS "vendorType",
        organization_type AS "organizationType",
        address,
        pan_number AS "panNumber",
        gst_number AS "gstNumber",
        account_holder_name AS "accountHolderName",
        bank_name AS "bankName",
        bank_account_number AS "bankAccountNumber",
        ifsc_code AS "ifscCode",
        bank_branch AS "bankBranch",
        bank_city AS "bankCity",
        account_type AS "accountType",
        languages,
        signature_data AS "signatureBytes",
        signature_file_name AS "signatureFileName",
        signature_mime_type AS "signatureMimeType"`,
      [
        req.user.id,
        values.vendorType,
        values.organizationType,
        values.address,
        values.panNumber,
        values.gstNumber,
        values.accountHolderName,
        values.bankName,
        values.bankAccountNumber,
        values.ifscCode,
        values.bankBranch,
        values.bankCity,
        values.accountType,
        values.languages,
        req.file ? req.file.buffer : null,
        req.file ? req.file.originalname : null,
        req.file ? req.file.mimetype : null
      ]
    );

    if (changedFields.length > 0) {
      await client.query(
        `INSERT INTO vendor_profile_change_logs
         (vendor_user_id, changed_fields)
         VALUES ($1, $2::jsonb)`,
        [req.user.id, JSON.stringify(changedFields)]
      );

      const message =
        `${values.fullName} updated their vendor profile. ` +
        `Changed fields: ${changedFields.join(", ")}.`;

      await client.query(
        `INSERT INTO notifications (
          user_id,
          title,
          message,
          notification_type,
          related_user_id
        )
        SELECT
          id,
          'Vendor profile updated',
          $1,
          'vendor_profile_update',
          $2
        FROM users
        WHERE role IN ('pm', 'accounts')
          AND is_active = TRUE`,
        [message, req.user.id]
      );
    }

    await client.query("COMMIT");

    const savedProfile = savedResult.rows[0];

    res.json({
      message: "Vendor profile saved successfully.",
      profile: {
        fullName: values.fullName,
        email: previous.email,
        vendorType: savedProfile.vendorType,
        organizationType: savedProfile.organizationType,
        address: savedProfile.address,
        panNumber: savedProfile.panNumber,
        gstNumber: savedProfile.gstNumber,
        accountHolderName: savedProfile.accountHolderName,
        bankName: savedProfile.bankName,
        bankAccountNumber: savedProfile.bankAccountNumber,
        ifscCode: savedProfile.ifscCode,
        bankBranch: savedProfile.bankBranch,
        bankCity: savedProfile.bankCity,
        accountType: savedProfile.accountType,
        languages: savedProfile.languages || [],
        signatureFileName: savedProfile.signatureFileName,
        signatureData: getSignatureDataUrl(
          savedProfile.signatureBytes,
          savedProfile.signatureMimeType
        )
      }
    });

  } catch (error) {
    await client.query("ROLLBACK");

    console.error("Profile update error:", error.message);

    res.status(500).json({
      message: "Unable to save vendor profile."
    });

  } finally {
    client.release();
  }
});

export default router;
