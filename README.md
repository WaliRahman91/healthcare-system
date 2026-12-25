# Smart Healthcare Data Management System

A hospital administration application that uses two databases together:

- **PostgreSQL** stores structured data: departments, staff, doctors, patients, appointments, invoices and payments.
- **MongoDB** stores flexible medical documents: medical records, prescriptions, laboratory reports and patient activity.

A Node.js backend (Express) combines both, and a React website shows the result. The backend has no ORM and no query builder. Every query is written out as SQL or as a MongoDB command. This is a university project. All people and medical data in it are fictional.

## What to look at first

| Topic | Where |
|---|---|
| The seven SQL tables | `database/sql/schema.sql` |
| SQL examples (JOIN, GROUP BY, SUM and more) | `database/sql/queries.sql` |
| The four MongoDB collections | `database/nosql/collections.js` |
| MongoDB examples (find, updateOne, aggregate and more) | `database/nosql/queries.js` |
| The SQL that the website runs, ready for pgAdmin | `database/sql/website_queries.sql` |
| The MongoDB commands that the website runs | `database/nosql/website_queries.js` |
| How both databases work together | `backend/services/hybrid_service.js` |
| Preparing for the viva, short version | `docs/Short_SQL_and_MongoDB_Viva_Guide.pdf` |
| Preparing for the viva, everything | `docs/Database_Code_Explanation_and_Viva_Guide.pdf` |

## 1. Install the tools

| Tool | Version | Used for |
|---|---|---|
| Node.js | 22 LTS or newer | Backend and frontend |
| PostgreSQL with pgAdmin | 16 or newer | SQL database |
| MongoDB Community Server | 8 | NoSQL database |
| MongoDB Shell (`mongosh`) | 2 | Runs the MongoDB scripts. It is a separate download. |
| MongoDB Compass | any | Looking at the documents |

Check them in a new terminal: `node --version` and `mongosh --version`. PostgreSQL and MongoDB must be running.

## 2. Set up the project (once)

Open a terminal in the `healthcare-system` folder.

### Windows (PowerShell)

```powershell
cd backend
npm.cmd install
copy .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
notepad .env
```

### macOS and Linux

```bash
cd backend
npm install
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
nano .env
```

In `.env`, change two lines:

1. `DATABASE_URL`: replace `YOUR_POSTGRES_PASSWORD` with your own PostgreSQL password. Special characters must be URL-encoded, for example `@` becomes `%40`.
2. `JWT_SECRET`: paste the long random text that the command above printed.

Then create the databases. The script asks you to choose a login for the administrator and one password for the sample doctors. Nothing appears while you type a password.

```powershell
npm.cmd run setup
```

(macOS and Linux: `npm run setup`)

Last, install the frontend:

```powershell
cd ..\frontend
npm.cmd install
```

(macOS and Linux: `cd ../frontend` and `npm install`)

## 3. Start it

**Windows:** double-click `start.bat`. It opens two windows and the website.

**Any system, by hand:** use two terminals.

```bash
# Terminal 1, in the backend folder (Windows: npm.cmd start)
npm start

# Terminal 2, in the frontend folder (Windows: npm.cmd run dev)
npm run dev
```

| Address | What it is |
|---|---|
| http://localhost:5173 | The website |
| http://localhost:8000/api/health | Shows whether both databases answer |

Log in with the administrator account that you created, or as a sample doctor, for example `amina.yusuf@hospital.example`, with the password that you chose for the doctors.

To stop, press `Ctrl+C` in both windows.

## See the queries while the website runs

The backend window prints every query that it sends, for both databases. The values are already filled in, so you can copy a query and run it yourself:

- **SQL:** paste it into the *Query Tool* of pgAdmin 4.
- **MongoDB:** paste it into `mongosh`, after `use healthcare_db`.

A copied INSERT, UPDATE or DELETE changes the data again. To only try it in pgAdmin, write `BEGIN;` before it and `ROLLBACK;` after it.

Put `SHOW_QUERIES=false` in `backend/.env` to turn the printing off. Password hashes are never printed.

In the code, `$1` and `$2` stand for values that PostgreSQL receives separately from the SQL. This prevents SQL injection. pgAdmin cannot run a query with `$1` in it, so use the printed query or `website_queries.sql`.

## Other commands

Run these in the `backend` folder. On Windows, write `npm.cmd` instead of `npm`.

| Command | What it does |
|---|---|
| `npm run setup` | Starts again with fresh sample data. It asks before deleting anything. |
| `node setup_database.js --no-sample` | The same, without sample data |
| `node setup_database.js --password` | Sets a new password for one account |
| `npm run dev` | Starts the backend and restarts it after each change in the code |
| `npm test` | Runs the tests in separate databases named `healthcare_test` |

## Using the tools

- **pgAdmin:** open the database `healthcare_db`, then *Query Tool*, and paste an example from `database/sql/queries.sql` or `database/sql/website_queries.sql`.
- **MongoDB Compass:** connect to `mongodb://localhost:27017` and open `healthcare_db`.
- **Postman:** send `POST http://localhost:8000/api/auth/login` first, then use the `access_token` as a Bearer token. `docs/API_DOCUMENTATION.md` lists every address.

## If something does not work

| Message | What to do |
|---|---|
| `Could not connect to PostgreSQL` | Check that the service is running and that the password in `.env` is right. |
| `MongoDB did not answer` | Start the MongoDB service. On Windows: *Services*, *MongoDB Server*, *Start*. |
| `mongosh was not found` | Install MongoDB Shell and open a new terminal. |
| `JWT_SECRET is missing` | Fill in `JWT_SECRET` in `backend/.env`. |
| "The server cannot be reached" on the website | The backend is not running. Look at its window for the error. |
| Amounts should be in another currency | Create `frontend/.env` with, for example, `VITE_CURRENCY=PKR` and restart the frontend. |

## More documentation

- [Architecture](docs/PROJECT_ARCHITECTURE.md): folders, request flow, login and roles
- [Database explanation](docs/DATABASE_EXPLANATION.md): every table, collection and hybrid operation
- [API documentation](docs/API_DOCUMENTATION.md): every endpoint
- [Viva guide](docs/DATABASE_VIVA_GUIDE.md): the text of the PDF. It has the code line by line, "what if I remove this", exercises, viva questions and a demonstration plan.
