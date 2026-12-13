"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

// Password field with a show/hide toggle. The button's name lives in hidden text,
// not aria-label, so the field is still found by its "Password" label.
function PasswordField({ autoComplete }) {
  const [shown, setShown] = useState(false);
  return (
    <label>Password
      <span className="pw-wrap">
        <input name="password" type={shown ? "text" : "password"} required autoComplete={autoComplete} />
        <button type="button" className="pw-toggle" aria-pressed={shown} onClick={() => setShown((s) => !s)} title={shown ? "Hide password" : "Show password"}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
            {shown && <path d="M4 4l16 16" />}
          </svg>
          <span className="sr-only">{shown ? "Hide password" : "Show password"}</span>
        </button>
      </span>
    </label>
  );
}

export default function AuthForm({ mode }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isRegister = mode === "register";

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    const body = Object.fromEntries(new FormData(e.currentTarget));
    const res = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) return setError(data.error);
    router.push(`/dashboard/${data.role}`);
    router.refresh();
  }

  return (
    <div className="auth">
      <section className="auth-intro">
        <p className="brand-lg">Textile Chain</p>
        <h1>Every bale, every bolt, on record.</h1>
        <p>Farmers, mills, manufacturers and importers record each batch as it moves along the chain. Quality is checked before a batch can be sent on, and the record can't be quietly changed later.</p>
        <ol className="auth-chain">
          <li>Farm</li><li>Textile mill</li><li>Manufacturer</li><li>Importer</li>
        </ol>
      </section>
      <form onSubmit={submit} className="auth-form">
        <h2>{isRegister ? "Create your account" : "Sign in"}</h2>
        <label>Actor ID<input name="actorId" required autoComplete="username" /></label>
        {isRegister && <label>Name or company<input name="name" required /></label>}
        <PasswordField autoComplete={isRegister ? "new-password" : "current-password"} />
        {isRegister && (
          <label>Your role in the chain
            <select name="role" required defaultValue="">
              <option value="" disabled>Choose a role</option>
              <option value="farmer">Farmer</option>
              <option value="mill">Textile mill</option>
              <option value="manufacturer">Manufacturer</option>
              <option value="importer">Importer</option>
            </select>
          </label>
        )}
        {error && <p className="alert alert-bad" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? "One moment" : isRegister ? "Create account" : "Sign in"}</button>
        <p className="muted small">
          {isRegister ? <>Already registered? <Link href="/login">Sign in</Link></> : <>New to Textile Chain? <Link href="/register">Create an account</Link></>}
        </p>
      </form>
    </div>
  );
}
