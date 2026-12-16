import dotenv from "dotenv";
import mysql from "mysql2/promise";

dotenv.config({ path: ".env.local", quiet: true });
for (const database of ["TDK_POS_TEST", "TDK_POS"]) {
  const connection = await mysql.createConnection({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database, connectTimeout: 5000 });
  try {
    const [columns] = await connection.execute("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? AND COLUMN_NAME IN (?,?) ORDER BY COLUMN_NAME", [database, "modifier_groups", "management_name", "default_option_id"]);
    console.log(JSON.stringify({ database, columns }));
  } finally { await connection.end(); }
}
