import { useState } from "react";
import { Navigate, useLocation } from "react-router-dom";

import logo from "../assets/logo.svg";
import { TextField, useForm } from "../components/FormFields.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { errorMessage } from "../services/api.js";

export default function Login() {
  const { user, loading, login } = useAuth();
  const location = useLocation();
  const { values, field } = useForm({ email: "", password: "" });
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

  if (loading) return null;
  if (user) return <Navigate to={location.state?.from ?? "/"} replace />;

  const submit = async (event) => {
    event.preventDefault();
    setSending(true);
    setError(null);
    try {
      await login(values.email, values.password);
    } catch (problem) {
      setError(errorMessage(problem));
      setSending(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center gap-3">
          <img src={logo} alt="" className="size-10" />
          <div>
            <h1 className="text-lg leading-tight font-semibold">Smart Healthcare</h1>
            <p className="text-muted">Hospital data management</p>
          </div>
        </div>
        <form onSubmit={submit} className="panel space-y-4 border-t-[3px] border-t-brand p-6">
          <TextField label="Email" type="email" required autoComplete="username" autoFocus {...field("email")} />
          <TextField label="Password" type="password" required autoComplete="current-password" {...field("password")} />
          {error && <p role="alert" className="rounded border border-bad/30 bg-bad-soft px-3 py-2 text-bad">{error}</p>}
          <button type="submit" disabled={sending} className="button button-primary w-full">
            {sending ? "Logging in..." : "Log in"}
          </button>
        </form>
        <p className="mt-4 text-muted">
          For hospital administrators and doctors. An administrator creates new accounts.
          This is a student project with fictional data.
        </p>
      </div>
    </main>
  );
}
