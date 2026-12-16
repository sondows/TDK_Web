import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import dotenv from "dotenv";
import mysql from "mysql2/promise";
dotenv.config({path:".env.local",quiet:true});assert.equal(process.env.DB_NAME,"TDK_POS_TEST");assert.equal(process.env.NODE_ENV,"test");
const options={host:process.env.DB_HOST,port:Number(process.env.DB_PORT??3306),user:process.env.DB_USER,password:process.env.DB_PASSWORD,database:"TDK_POS_TEST"};
const direct=await mysql.createConnection(options),pool=mysql.createPool({...options,connectionLimit:1});
async function snapshot(){const out={};for(const table of ["menus","qr_menu_descriptions","qr_menu_origin_items","qr_menu_origin_translations"]){const [rows]=await direct.query(`SELECT * FROM \`${table}\``);out[table]=createHash("sha256").update(JSON.stringify(rows.map(JSON.stringify).sort())).digest("hex");}return out;}
let before;
try{
  const [[server]]=await direct.query("SELECT DATABASE() name");assert.equal(server.name,"TDK_POS_TEST");before=await snapshot();
  const connection=await pool.getConnection();
  await connection.query("CREATE TEMPORARY TABLE menus(menu_id BIGINT UNSIGNED PRIMARY KEY) ENGINE=InnoDB");
  await connection.query("CREATE TEMPORARY TABLE qr_menu_descriptions(menu_id BIGINT UNSIGNED NOT NULL,locale_code VARCHAR(5) NOT NULL,short_description VARCHAR(1000) NOT NULL,detail_description TEXT NOT NULL,origin_description TEXT NULL,updated_by_staff_id BIGINT NULL,created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(menu_id,locale_code)) ENGINE=InnoDB");
  await connection.query("INSERT INTO menus(menu_id) VALUES(1)");await connection.query("INSERT INTO qr_menu_descriptions(menu_id,locale_code,short_description,detail_description,origin_description) VALUES(1,'ko','','',NULL)");connection.release();globalThis.__tdkonMysqlPool=pool;
  const route=await import("../src/app/api/admin/menu-descriptions/[menuId]/route.ts");
  const put=body=>route.PUT(new Request("http://localhost/api",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify(body)}),{params:Promise.resolve({menuId:"1"})});
  assert.equal((await put({shortDescription:"short",detailDescription:"detail",originDescription:"structured fallback",preserveOrigin:true})).status,200);
  let [[row]]=await pool.query("SELECT origin_description FROM qr_menu_descriptions WHERE menu_id=1 AND locale_code='ko'");assert.equal(row.origin_description,null);
  assert.equal((await put({shortDescription:"short",detailDescription:"detail",originDescription:"explicit origin",preserveOrigin:false})).status,200);
  [[row]]=await pool.query("SELECT origin_description FROM qr_menu_descriptions WHERE menu_id=1 AND locale_code='ko'");assert.equal(row.origin_description,"explicit origin");
  console.log(JSON.stringify({database:"TDK_POS_TEST",temporaryTables:true,authentication:"MOCK",preserveOrigin:"PASS",explicitOrigin:"PASS"}));
}finally{await pool.end();delete globalThis.__tdkonMysqlPool;if(before){assert.deepEqual(await snapshot(),before);console.log(JSON.stringify({protectedHashes:"MATCH",temporaryTables:"REMOVED_ON_DISCONNECT"}));}await direct.end();}
