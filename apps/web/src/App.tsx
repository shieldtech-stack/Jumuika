import { useEffect, useState } from "react";
import { api, clearToken, getToken, setToken } from "./api";
import type { User, Membership } from "./types";
import LoginPage from "./pages/Login";
import AppShell from "./pages/AppShell";

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadMe() {
    try {
      setLoading(true);
      const token = getToken();
      if (!token) { setUser(null); setMemberships([]); return; }
      const data = await api<{ user: User & { memberships: Membership[] } }>("/api/auth/me");
      setUser(data.user);
      setMemberships(data.user.memberships || []);
      setError(null);
    } catch (e: any) {
      clearToken();
      setUser(null);
      setMemberships([]);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadMe(); }, []);

  async function handleLogin(token: string) {
    setToken(token);
    await loadMe();
  }

  function handleLogout() {
    clearToken();
    setUser(null);
    setMemberships([]);
  }

  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-600">Loading Jumuika...</div>;
  }

  if (!user) {
    return <LoginPage onLoggedIn={handleLogin} initialError={error} />;
  }

  return <AppShell user={user} memberships={memberships} onLogout={handleLogout} refreshMe={loadMe} />;
}
