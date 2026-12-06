import { useState } from "react";
import { api, setToken } from "../api";

export default function LoginPage({ onLoggedIn, initialError }: { onLoggedIn: (token: string) => Promise<void>; initialError?: string | null }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("0712345678");
  const [password, setPassword] = useState("password123");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError || null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true); setError(null);
    try {
      const path = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body = mode === "login" ? { phone, password } : { name, phone, password };
      const data = await api<{ token: string }>(path, { method: "POST", body: JSON.stringify(body) });
      await onLoggedIn(data.token);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-emerald-50 to-slate-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-700 text-white font-black text-xl shadow-sm">J</div>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">Jumuika</h1>
          <p className="text-sm text-slate-600 mt-1">The operating system for Kenyan groups</p>
        </div>
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex gap-2 mb-5">
            <button onClick={() => setMode("login")} className={`flex-1 py-2 rounded-lg text-sm font-semibold ${mode==="login"?"bg-emerald-700 text-white":"bg-slate-100 text-slate-600"}`}>Sign in</button>
            <button onClick={() => setMode("register")} className={`flex-1 py-2 rounded-lg text-sm font-semibold ${mode==="register"?"bg-emerald-700 text-white":"bg-slate-100 text-slate-600"}`}>Register</button>
          </div>
          <form onSubmit={submit} className="space-y-4">
            {mode === "register" && (
              <label className="block">
                <span className="text-sm font-medium text-slate-700">Full name</span>
                <input value={name} onChange={e=>setName(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" placeholder="Wanjiku Kamau" />
              </label>
            )}
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Phone number</span>
              <input value={phone} onChange={e=>setPhone(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" placeholder="0712 345 678" />
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Password</span>
              <input type="password" value={password} onChange={e=>setPassword(e.target.value)} required className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" placeholder="••••••••" />
            </label>
            {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>}
            <button disabled={loading} className="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-60">
              {loading ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
            </button>
          </form>
          <p className="mt-4 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <span className="font-semibold text-slate-700">Demo:</span> 0712345678 / password123 (seeded after DB setup)
          </p>
        </div>
      </div>
    </div>
  );
}
