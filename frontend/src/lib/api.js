import { useMemo, useRef } from "react";
import axios from "axios";
import { useAuth } from "@clerk/react";

const API = `${(process.env.REACT_APP_API_URL || process.env.REACT_APP_BACKEND_URL || "").replace(/\/+$/, "")}/api`;

export function useApi() {
  const { getToken } = useAuth();
  const ref = useRef(getToken);
  ref.current = getToken;
  return useMemo(() => {
    const inst = axios.create({ baseURL: API });
    inst.interceptors.request.use(async (cfg) => {
      const token = await ref.current();
      if (token) cfg.headers.Authorization = `Bearer ${token}`;
      return cfg;
    });
    return inst;
  }, []);
}

export function errMsg(e) {
  const d = e?.response?.data?.detail;
  if (Array.isArray(d)) return d.map((x) => (x.msg || "").replace(/^Value error, /, "")).join("; ");
  return d || "Не удалось выполнить запрос. Проверьте соединение.";
}
