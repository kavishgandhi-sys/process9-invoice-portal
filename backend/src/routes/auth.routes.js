
import express from "express";
import jwt from "jsonwebtoken";
import pool from "../config/db.js";

const router = express.Router();

// REGISTRATION DISABLED
// All authentication is handled by Company Auth.
router.post("/register", (req, res) => {
  return res.status(403).json({
    message: "Registration is managed through the company system."
  });
});


// COMPANY AUTH LOGIN
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: "Email and password are required."
      });
    }

    if (
      !process.env.JWT_SECRET ||
      !process.env.COMPANY_AUTH_URL ||
      !process.env.COMPANY_AUTH_RETURN_URL
    ) {
      console.error("Authentication configuration is missing.");

      return res.status(500).json({
        message: "Authentication configuration is missing."
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // 1. Verify credentials with Company Auth
    let authResponse;

    try {
      const companyResponse = await fetch(
        process.env.COMPANY_AUTH_URL,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json"
          },
          body: JSON.stringify({
            Email: normalizedEmail,
            Password: password,
            LastIP: "127.0.0.1",
            Objective: null,
            returnUrl: process.env.COMPANY_AUTH_RETURN_URL
          }),
          signal: AbortSignal.timeout(15000)
        }
      );

      authResponse = await companyResponse.json();
      

      if (
        !companyResponse.ok ||
        !authResponse.userToken ||
        authResponse.error
      ) {
        return res.status(401).json({
          message: "Company authentication failed. Please check your credentials."
        });
      }

    } catch (authError) {
      console.error("Company Auth API error:", authError.message);

      return res.status(502).json({
        message: "Unable to connect to company authentication service."
      });
    }
   
    // 2. Find existing user.
    let result = await pool.query(
      `SELECT id, full_name, email, role, is_active
       FROM users
       WHERE LOWER(email) = $1`,
      [normalizedEmail]
    );

    let user = result.rows[0];

    // 3. If user is new, automatically create Vendor account.
    if (!user) {
      const nameFromEmail = normalizedEmail.split("@")[0];

      const insertResult = await pool.query(
        `INSERT INTO users
          (full_name, email, password_hash, role, is_active)
         VALUES ($1, $2, NULL, 'vendor', TRUE)
         ON CONFLICT (LOWER(email)) DO NOTHING
         RETURNING id, full_name, email, role, is_active`,
        [nameFromEmail, normalizedEmail]
      );

      user = insertResult.rows[0];

      // Another simultaneous login may have created this user first.
      if (!user) {
        result = await pool.query(
          `SELECT id, full_name, email, role, is_active
           FROM users
           WHERE LOWER(email) = $1`,
          [normalizedEmail]
        );

        user = result.rows[0];
      }
    }

    if (!user) {
      return res.status(500).json({
        message: "Unable to create or find your Billing account."
      });
    }

    // 4. Check account status.
    if (!user.is_active) {
      return res.status(403).json({
        message: "Your Billing System account is inactive."
      });
    }

    // 5. Check assigned role.
    const allowedRoles = ["vendor", "pm", "accounts"];

    if (!allowedRoles.includes(user.role)) {
      return res.status(403).json({
        message: "Your account does not have a valid Billing System role."
      });
    }

    // 6. Generate Billing System JWT.
    const token = jwt.sign(
      {
        sub: user.id,
        role: user.role
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "8h"
      }
    );
    

    // 7. Update last login.
    await pool.query(
      `UPDATE users
       SET last_login_at = NOW()
       WHERE id = $1`,
      [user.id]
    );

    return res.json({
      message: "Login successful.",
      token,
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        role: user.role
      }
    });

  } catch (error) {
    console.error("Login error:", error.message);

    return res.status(500).json({
      message: "Login failed."
    });
  }
});

export default router;
