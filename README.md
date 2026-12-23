# Smart Healthcare Data Management System

A hospital administration application that uses two databases together:

- **PostgreSQL** stores structured data: departments, staff, doctors, patients, appointments, invoices and payments.
- **MongoDB** stores flexible medical documents: medical records, prescriptions, laboratory reports and patient activity.

A FastAPI backend combines both, and a React website shows the result. This is a university project. All people and medical data in it are fictional.

## What to look at first

| Topic | Where |
|---|---|
| The seven SQL tables | `database/sql/schema.sql` |
| SQL examples (JOIN, GROUP BY, SUM and more) | `database/sql/queries.sql` |
| The four MongoDB collections | `database/nosql/collections.js` |
| MongoDB examples (find, updateOne, aggregate and more) | `database/nosql/queries.js` |
| How both databases work together | `backend/services/hybrid_service.py` |
| Preparing for the viva | `docs/Database_Code_Explanation_and_Viva_Guide.pdf` |

## 1. Install the tools

| Tool | Version | Used for |
|---|---|---|
| Python | 3.11 or newer | Backend |
| Node.js | 22 LTS or newer | Frontend |
| PostgreSQL with pgAdmin | 16 or newer | SQL database |
| MongoDB Community Server | 8 | NoSQL database |
| MongoDB Shell (`mongosh`) | 2 | Runs the MongoDB scripts. It is a separate download. |
| MongoDB Compass | any | Looking at the documents |

Check them in a new terminal: `python --version`, `node --version` and `mongosh --version`. PostgreSQL and MongoDB must be running.

## 2. Set up the project (once)

Open a terminal in the `healthcare-system` folder.

### Windows (PowerShell)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env
.venv\Scripts\python -c "import secrets; print(secrets.token_hex(32))"
notepad .env
```

### macOS and Linux

```bash
cd backend
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
cp .env.example .env
.venv/bin/python -c "import secrets; print(secrets.token_hex(32))"
nano .env
```

In `.env`, change two lines:

1. `DATABASE_URL`: replace `YOUR_POSTGRES_PASSWORD` with your own PostgreSQL password. Special characters must be URL-encoded, for example `@` becomes `%40`.
2. `JWT_SECRET`: paste the long random text that the command above printed.

Then create the databases. The script asks you to choose a login for the administrator and one password for the sample doctors. Nothing appears while you type a password.

```powershell
.venv\Scripts\python setup_database.py
```

(macOS and Linux: `.venv/bin/python setup_database.py`)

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
# Terminal 1, in the backend folder (Windows: .venv\Scripts\python)
.venv/bin/python -m uvicorn main:app --reload

# Terminal 2, in the frontend folder (Windows: npm.cmd)
npm run dev
```

| Address | What it is |
|---|---|
| http://localhost:5173 | The website |
| http://localhost:8000/docs | Swagger, to try every API endpoint |
| http://localhost:8000/api/health | Shows whether both databases answer |

Log in with the administrator account that you created, or as a sample doctor, for example `amina.yusuf@hospital.example`, with the password that you chose for the doctors.

To stop, press `Ctrl+C` in both windows.

## Other commands

Run these in the `backend` folder with the Python from `.venv`.

| Command | What it does |
|---|---|
| `python setup_database.py` | Starts again with fresh sample data. It asks before deleting anything. |
| `python setup_database.py --no-sample` | The same, without sample data |
| `python setup_database.py --password` | Sets a new password for one account |
| `python -m pytest` | Runs the tests in separate databases named `healthcare_test` |

## Using the tools

- **pgAdmin:** open the database `healthcare_db`, then *Query Tool*, and paste an example from `database/sql/queries.sql`.
- **MongoDB Compass:** connect to `mongodb://localhost:27017` and open `healthcare_db`.
- **Postman:** choose *Import* and enter `http://localhost:8000/openapi.json`. Send `POST /api/auth/login` first, then use the `access_token` as a Bearer token.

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
