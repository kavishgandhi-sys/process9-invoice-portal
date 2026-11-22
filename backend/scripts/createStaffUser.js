
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import bcrypt from "bcryptjs";
import pool from "../src/config/db.js";

const rl = readline.createInterface({
  input: stdin,
  output: stdout
});

async function main() {
  try {
    const fullName = (await rl.question("Full name: ")).trim();
    const email = (await rl.question("Email: ")).trim().toLowerCase();
    const role = (await rl.question("Role (pm/accounts): ")).trim();
    const password = await rl.question("Password (min 8 characters): ");

    if (!fullName || !email || password.length < 8) {
      throw new Error("Please enter valid details and a password of at least 8 characters.");
    }

    if (!["pm", "accounts"].includes(role)) {
      throw new Error("Role must be pm or accounts.");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, full_name, email, role`,
      [fullName, email, passwordHash, role]
    );

    console.log("\nStaff account created successfully:");
    console.table(result.rows);

  } catch (error) {
    console.error("\nAccount creation failed:", error.message);
  } finally {
    rl.close();
    await pool.end();
  }
}

main();
