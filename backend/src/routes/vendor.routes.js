
import express from "express";
import pool from "../config/db.js";
import {
  authenticateToken,
  authorizeRoles
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(authenticateToken, authorizeRoles("vendor"));

// GET VENDOR PROFILE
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
        vp.account_holder_name AS "accountHolderName",
        vp.bank_name AS "bankName",
        vp.bank_account_number AS "bankAccountNumber",
        vp.ifsc_code AS "ifscCode",
        vp.bank_branch AS "bankBranch",
        vp.bank_city AS "bankCity",
        vp.account_type AS "accountType",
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
      ...profile
    } = row;

    res.json({
      fullName,
      email,
      profile
    });

  } catch (error) {
    console.error("Profile fetch error:", error.message);

    res.status(500).json({
      message: "Unable to fetch vendor profile."
    });
  }
});


// GET ACTIVE PROJECT MANAGERS FOR INVOICE FORM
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


// CREATE OR UPDATE VENDOR PROFILE
router.put("/profile", async (req, res) => {
  const {
    fullName,
    vendorType,
    organizationType,
    address,
    panNumber,
    accountHolderName,
    bankName,
    bankAccountNumber,
    ifscCode,
    bankBranch,
    bankCity,
    accountType
  } = req.body;

  const values = {
    fullName: fullName?.trim(),
    vendorType: vendorType?.trim(),
    organizationType,
    address: address?.trim(),
    panNumber: panNumber?.trim().toUpperCase(),
    accountHolderName: accountHolderName?.trim(),
    bankName: bankName?.trim(),
    bankAccountNumber: bankAccountNumber?.trim(),
    ifscCode: ifscCode?.trim().toUpperCase(),
    bankBranch: bankBranch?.trim(),
    bankCity: bankCity?.trim(),
    accountType: accountType?.trim()
  };

  if (Object.values(values).some(value => !value)) {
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
        vp.bank_city AS "bankCity",
        vp.account_type AS "accountType"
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

    const fields = Object.keys(values);
    const changedFields = [];

    if (!previous.profileUserId) {
      changedFields.push("profile_created");
    } else {
      for (const field of fields) {
        if ((previous[field] || "") !== (values[field] || "")) {
          changedFields.push(field);
        }
      }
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
        account_holder_name,
        bank_name,
        bank_account_number,
        ifsc_code,
        bank_branch,
        bank_city,
        account_type
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)

      ON CONFLICT (user_id)
      DO UPDATE SET
        vendor_type = EXCLUDED.vendor_type,
        organization_type = EXCLUDED.organization_type,
        address = EXCLUDED.address,
        pan_number = EXCLUDED.pan_number,
        account_holder_name = EXCLUDED.account_holder_name,
        bank_name = EXCLUDED.bank_name,
        bank_account_number = EXCLUDED.bank_account_number,
        ifsc_code = EXCLUDED.ifsc_code,
        bank_branch = EXCLUDED.bank_branch,
        bank_city = EXCLUDED.bank_city,
        account_type = EXCLUDED.account_type,
        updated_at = NOW()

      RETURNING
        vendor_type AS "vendorType",
        organization_type AS "organizationType",
        address,
        pan_number AS "panNumber",
        account_holder_name AS "accountHolderName",
        bank_name AS "bankName",
        bank_account_number AS "bankAccountNumber",
        ifsc_code AS "ifscCode",
        bank_branch AS "bankBranch",
        bank_city AS "bankCity",
        account_type AS "accountType"`,
      [
        req.user.id,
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

    res.json({
      message: "Vendor profile saved successfully.",
      profile: {
        fullName: values.fullName,
        email: previous.email,
        ...savedResult.rows[0]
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
