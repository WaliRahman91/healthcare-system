// MongoDB connection with mongoose.
//
// Mongoose only opens and watches the connection. There are no mongoose schemas
// or models: the code calls the collections directly, with the same queries as
// in the MongoDB shell, for example db.medical_records.find({ ... }).
// The rules for the documents are in database/nosql/collections.js.
import mongoose from "mongoose";

import { MONGO_DB_NAME, MONGO_URI, SHOW_QUERIES } from "../config.js";
import { HttpError } from "../utils/errors.js";
import { logMongoCommand } from "./query_log.js";

export const { ObjectId } = mongoose.mongo;

function collection(name) {
  if (mongoose.connection.readyState !== mongoose.STATES.connected) {
    throw new HttpError(503, "MongoDB is not available");
  }
  return mongoose.connection.db.collection(name);
}

export const db = {
  get medical_records() { return collection("medical_records"); },
  get prescriptions() { return collection("prescriptions"); },
  get lab_reports() { return collection("lab_reports"); },
  get patient_activity() { return collection("patient_activity"); },
};

export async function connectMongo() {
  await mongoose.connect(MONGO_URI, {
    dbName: MONGO_DB_NAME,
    serverSelectionTimeoutMS: 5000,
    heartbeatFrequencyMS: 2000, // notice quickly when MongoDB stops or comes back
    monitorCommands: SHOW_QUERIES,
  });
  if (SHOW_QUERIES) mongoose.connection.getClient().on("commandStarted", logMongoCommand);
}

/** The server also starts without MongoDB and connects as soon as it is there. */
export async function keepTryingMongo() {
  try {
    await connectMongo();
    console.log("MongoDB connected");
  } catch (error) {
    console.error("MongoDB is not available, trying again:", error.message);
    setTimeout(keepTryingMongo, 5000);
  }
}

export async function pingMongo() {
  collection("medical_records"); // throws when there is no connection
  await mongoose.connection.db.command({ ping: 1 });
}

export const closeMongo = () => mongoose.disconnect();
