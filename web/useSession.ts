// Sessão, tema e atualização em tempo real.
import { useCallback, useEffect, useState } from "react";
import { api, getToken, setToken, openEvents, type MeResponse } from "./api";

// Barramento de eventos de corrida: qualquer useActiveRide montado recarrega
// quando chega evento SSE (posição do motorista, mudança de status, mensagem…).
const rideBus = new Set<() => void>();

export function useSession() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loading, setLoading] = useState(!!getToken());

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setMe(null);
      setLoading(false);
      return;
    }
    try {
      const m = await api.get<MeResponse>("/api/me");
      setMe(m);
    } catch {
      setMe(null);
      if (getToken()) setToken(null); // sessão recusada pelo app (papel errado) — volta pro login
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const close = openEvents(() => {
      refresh();
      rideBus.forEach((f) => f());
    });
    return close;
  }, [refresh]);

  return { me, loading, refresh };
}

export function useTheme(): [string, () => void] {
  const [theme, setTheme] = useState<string>(() => localStorage.getItem("vv_theme") ?? "light");
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("vv_theme", theme);
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "light" ? "dark" : "light"))];
}

/** Corrida ativa em detalhe (recarrega quando muda). */
export function useActiveRide(activeRideId: number | null | undefined) {
  const [detail, setDetail] = useState<import("./api").RideDetail | null>(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!activeRideId) return;
    const bump = () => setNonce((n) => n + 1);
    rideBus.add(bump);
    return () => {
      rideBus.delete(bump);
    };
  }, [activeRideId]);
  useEffect(() => {
    if (!activeRideId) {
      setDetail(null);
      return;
    }
    let alive = true;
    api
      .get<import("./api").RideDetail>(`/api/rides/${activeRideId}`)
      .then((d) => alive && setDetail(d))
      .catch(() => alive && setDetail(null));
    return () => {
      alive = false;
    };
  }, [activeRideId, nonce]);
  return { detail, reload: () => setNonce((n) => n + 1) };
}