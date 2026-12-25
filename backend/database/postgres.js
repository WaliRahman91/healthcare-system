// PostgreSQL connection with the "pg" package. All SQL is written by hand.
import pg from "pg";

import { DATABASE_URL } from "../config.js";
import { logSql } from "./query_log.js";

// pg returns these types as text or as a local date. Convert them once here.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number); // money and averages
pg.types.setTypeParser(pg.types.builtins.INT8, Number); // COUNT(*)
pg.types.setTypeParser(pg.types.builtins.DATE, (text) => text); // "1991-04-12"

// The pool keeps a few open connections and reuses them.
export const pool = new pg.Pool({ connectionString: DATABASE_URL, connectionTimeoutMillis: 5000 });
pool.on("error", (error) => console.error("PostgreSQL connection lost:", error.message));

/**
 * Run one SQL statement and return its rows.
 *
 * $1, $2, ... are placeholders. PostgreSQL receives the values separately from
 * the SQL text, so a user can never change the query (no SQL injection).
 */
export async function query(sql, values = []) {
  logSql(sql, values);
  const result = await pool.query(sql, values);
  return result.rows;
}

/**
 * Collects the conditions of a search. Only the filters that are really used
 * become part of the SQL, so the query stays short.
 *
 *   const filter = createFilter();
 *   if (status) filter.add("a.status = ?", status);
 *   await query(`SELECT ... ${filter.where()} LIMIT ${filter.value(15)}`, filter.values);
 *
 * The SQL then says "WHERE a.status = $1 LIMIT $2" and never contains the values.
 */
export function createFilter() {
  const conditions = [];
  const values = [];
  const value = (item) => `$${values.push(item)}`;
  return {
    values,
    value,
    add: (condition, item) => conditions.push(condition.replaceAll("?", value(item))),
    where: () => (conditions.length ? `WHERE ${conditions.join(" AND ")}` : ""),
  };
}

/**
 * Run several statements as one transaction: all of them or none of them.
 *
 *   await transaction(async (query) => {
 *     await query("INSERT ...");
 *     await query("UPDATE ...");
 *   });
 */
export async function transaction(work) {
  const client = await pool.connect(); // every statement must use the same connection
  const run = async (sql, values = []) => {
    logSql(sql, values);
    const result = await client.query(sql, values);
    return result.rows;
  };
  let connectionError;
  const onError = (error) => { connectionError = error; };
  client.on("error", onError);
  try {
    await run("BEGIN");
    const result = await work(run);
    await run("COMMIT");
    return result;
  } catch (error) {
    await run("ROLLBACK").catch((rollbackError) => { connectionError = rollbackError; });
    throw error;
  } finally {
    client.off("error", onError);
    client.release(connectionError); // a broken connection is thrown away
  }
}
