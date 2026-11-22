
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import pool from "./config/db.js";
import authRoutes from "./routes/auth.routes.js";
import vendorRoutes from "./routes/vendor.routes.js";
import invoiceRoutes from "./routes/invoices.routes.js";
import pmRoutes from "./routes/pm.routes.js";
import accountsRoutes from "./routes/accounts.routes.js";

dotenv.config();

const app = express();

app.use(cors({
  origin: "http://localhost:5173"
}));

app.use(express.json());

// Homepage
app.get("/", (req, res) => {
  res.json({
    message: "Process9 Billing Portal API is running"
  });
});

// Database health check
app.get("/api/health", async (req, res) => {
  try {
    const result = await pool.query("SELECT NOW()");

    res.json({
      status: "OK",
      database: "Connected",
      time: result.rows[0].now
    });

  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      status: "ERROR",
      database: "Not connected"
    });
  }
});

// Authentication routes
app.use("/api/auth", authRoutes);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
});

app.use("/api/vendor", vendorRoutes);
app.use("/api/vendor/invoices", invoiceRoutes);
app.use("/api/pm", pmRoutes);
app.use("/api/accounts", accountsRoutes);