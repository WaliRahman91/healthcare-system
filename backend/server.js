// Start with:  npm start
import app from "./app.js";
import { PORT, SHOW_QUERIES } from "./config.js";
import { closeMongo, keepTryingMongo } from "./database/mongo.js";
import { pool } from "./database/postgres.js";

keepTryingMongo();
const server = app.listen(PORT, "127.0.0.1", (error) => {
  if (error) {
    console.error(error.code === "EADDRINUSE" ? `Port ${PORT} is already in use.` : error);
    process.exit(1);
  }
  console.log(`Backend running at http://localhost:${PORT}`);
  if (SHOW_QUERIES) console.log("Every SQL and MongoDB query is printed here.");
});

// Close the connections of both databases when the server stops.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    server.close();
    server.closeAllConnections();
    Promise.allSettled([pool.end(), closeMongo()]).then(() => process.exit(0));
  });
}
