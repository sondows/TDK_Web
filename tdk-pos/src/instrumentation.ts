export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE !== "phase-production-build") {
    const { pool } = await import("@/db");
    const { apiCredentialSettingKeys, initializeApiMasterKey } = await import("@/lib/api-master-key");
    await initializeApiMasterKey(async expected => {
      const connection = await pool.getConnection();
      try {
        const [selected] = await connection.query<import("mysql2").RowDataPacket[]>("SELECT DATABASE() AS dbName");
        if (selected[0]?.dbName !== expected) throw new Error("API secret database mismatch");
        const [rows] = await connection.query<import("mysql2").RowDataPacket[]>(
          `SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN (${apiCredentialSettingKeys.map(() => "?").join(",")})`,
          apiCredentialSettingKeys,
        );
        return new Map<string, string>(rows.map(row => [row.setting_key, row.setting_value]));
      } finally { connection.release(); }
    });
  }
  const { scheduleQrCartAnalyticsRetention } = await import("@/lib/qr-cart-retention");
  const { scheduleKasiHolidayAutoSync } = await import("@/lib/kasi-holiday-service");
  scheduleQrCartAnalyticsRetention();
  scheduleKasiHolidayAutoSync();
}
