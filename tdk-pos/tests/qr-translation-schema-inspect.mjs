import assert from "node:assert/strict";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});
for(const database of ["TDK_POS_TEST","TDK_POS"]) {
  const c=await mysql.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database,connectTimeout:5000});
  try {
    const [[identity]]=await c.query("SELECT DATABASE() name, VERSION() version, @@hostname hostname");assert.equal(identity.name,database);
    const [cols]=await c.query("SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='menu_localization_sources' ORDER BY ORDINAL_POSITION");
    const [rows]=await c.query("SELECT field_code,locale_code,COUNT(*) n FROM menu_localization_entries GROUP BY field_code,locale_code ORDER BY field_code,locale_code");
    const [legacy]=await c.query("SELECT language_code,COUNT(*) n,SUM(description IS NOT NULL AND TRIM(description)<>'') descriptions FROM menu_translations GROUP BY language_code ORDER BY language_code");
    const [descriptionLocales]=await c.query("SELECT locale_code,COUNT(*) n,SUM(short_description IS NOT NULL AND TRIM(short_description)<>'') shorts,SUM(detail_description IS NOT NULL AND TRIM(detail_description)<>'') details FROM qr_menu_descriptions WHERE locale_code<>'ko' GROUP BY locale_code");
    const [[visible]]=await c.query("SELECT COUNT(*) n FROM menus m JOIN menu_categories c ON c.category_id=m.category_id WHERE m.is_active=1 AND m.is_qr_visible=1 AND c.is_active=1");
    console.log(JSON.stringify({database,hostname:identity.hostname,version:identity.version,columns:cols,translations:rows,legacy,descriptionLocales,visibleMenus:visible.n}));
  }finally{await c.end();}
}
