// Prints each query in the backend window, ready to paste:
//   SQL into the Query Tool of pgAdmin 4, MongoDB into mongosh or Compass.
// Turn it off with SHOW_QUERIES=false in .env.
import pg from "pg";

import { SHOW_QUERIES } from "../config.js";

/** Replace $1, $2, ... by the real values. Used only for printing, never for running. */
export function fillInValues(sql, values) {
  return sql.replace(/\$(\d+)/g, (_, number) => toSqlText(values[number - 1]));
}

function toSqlText(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date) return `'${value.toISOString()}'`;
  if (Array.isArray(value)) return `'{${value.join(",")}}'`;
  if (value.startsWith("$2")) return "'(password hash)'";
  return pg.escapeLiteral(value);
}

/** Write a value the way the MongoDB shell does: { patient_id: "...", total: 1 } */
export function toShellText(value) {
  if (value instanceof Date) return `ISODate("${value.toISOString()}")`;
  if (value?._bsontype === "ObjectId") return `ObjectId("${value}")`;
  if (value instanceof RegExp) return String(value);
  if (Array.isArray(value)) return `[${value.map(toShellText).join(", ")}]`;
  if (value !== null && typeof value === "object") {
    const fields = Object.entries(value).map(([name, item]) => {
      const key = /^[\w$]+$/.test(name) ? name : JSON.stringify(name);
      return `${key}: ${toShellText(item)}`;
    });
    return fields.length ? `{ ${fields.join(", ")} }` : "{}";
  }
  return JSON.stringify(value) ?? "undefined";
}

/** Remove the indentation that the SQL has inside the JavaScript code. */
export function trimSql(sql) {
  const lines = sql.replace(/^\s*\n|\s+$/g, "").split("\n");
  const indents = lines.slice(sql.startsWith("\n") ? 0 : 1).filter((line) => line.trim());
  const indent = Math.min(...indents.map((line) => line.search(/\S/)), 40);
  return lines.map((line, index) => (index === 0 && !sql.startsWith("\n") ? line : line.slice(indent))).join("\n");
}

export function logSql(sql, values) {
  if (SHOW_QUERIES) console.log(`\n-- PostgreSQL\n${fillInValues(trimSql(sql), values)};`);
}

export function logMongoCommand({ commandName, command }) {
  const text = shellCommand(commandName, command);
  if (text) console.log(`\n// MongoDB\ndb.${command[commandName]}.${text}`);
}

/** Turn the command that was sent to MongoDB back into the shell method. */
function shellCommand(name, command) {
  const show = toShellText;
  if (name === "find") {
    const fields = command.projection ? `, ${show(command.projection)}` : "";
    if (command.singleBatch) return `findOne(${show(command.filter)}${fields})`;
    return `find(${show(command.filter)}${fields})`
      + (command.sort ? `.sort(${show(Object.fromEntries(command.sort))})` : "")
      + (command.skip ? `.skip(${command.skip})` : "")
      + (command.limit ? `.limit(${command.limit})` : "");
  }
  if (name === "insert") return `insertOne(${show(command.documents[0])})`;
  if (name === "update") {
    const [{ q, u, multi }] = command.updates;
    return `${multi ? "updateMany" : "updateOne"}(${show(q)}, ${show(u)})`;
  }
  if (name === "delete") {
    const [{ q, limit }] = command.deletes;
    return `${limit === 1 ? "deleteOne" : "deleteMany"}(${show(q)})`;
  }
  if (name === "aggregate" && command.pipeline.at(-1)?.$group?.n) { // sent by countDocuments
    return `countDocuments(${show(command.pipeline[0].$match ?? {})})`;
  }
  if (name === "aggregate") return `aggregate(${show(command.pipeline)})`;
  if (name === "distinct") return `distinct("${command.key}", ${show(command.query)})`;
  return null; // ping and other internal commands
}
