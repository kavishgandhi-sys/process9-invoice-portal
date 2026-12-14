import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const { Pool } = pg;

const isNeon = process.env.DB_MODE === "neon";

const pool = isNeon
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: {
        rejectUnauthorized: false
      },
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    })
  : new Pool({
      user: process.env.DB_USER,
      host: process.env.DB_HOST,
      database: process.env.DB_NAME,
      password: process.env.DB_PASSWORD,
      port: Number(process.env.DB_PORT || 5432)
    });

export default pool;