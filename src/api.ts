import { useEffect, useState } from "react";
import { catalogFromDB, type Covers, type Recipe, type StoredRecipe } from "../shared/catalog";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    ...options,
    headers,
    cache: "no-store",
    credentials: "same-origin",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    throw new ApiError(response.status, data?.error || "O serviço não respondeu. Tente novamente.");
  }
  return data as T;
}

export async function loadCatalog(signal?: AbortSignal) {
  const stored = await api<StoredRecipe[]>("/api/recipes", { signal });
  if (!Array.isArray(stored)) throw new Error("O catálogo recebido está inválido.");
  return catalogFromDB(stored);
}

export function loadCovers(signal?: AbortSignal) {
  return api<{ covers: Covers; configured: boolean }>("/api/settings", { signal });
}

export function legacyCovers(): Covers | undefined {
  try {
    const data = JSON.parse(localStorage.getItem("capas") || "null");
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    return {
      hero: typeof data.hero === "string" ? data.hero : undefined,
      cats: Object.fromEntries(
        Object.entries(data.cats || {}).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      ),
    };
  } catch {}
}

export function useCatalog() {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [covers, setCovers] = useState<Covers>({});
  const [catalogError, setCatalogError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    loadCatalog(controller.signal)
      .then(setRecipes)
      .catch(() => {
        if (!controller.signal.aborted)
          setCatalogError(
            "Não foi possível carregar as receitas. Confira a conexão e tente recarregar a página.",
          );
      });
    loadCovers(controller.signal)
      .then(({ covers, configured }) =>
        setCovers((configured ? covers : legacyCovers() || covers) || {}),
      )
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return { recipes, covers, catalogError };
}

/** Indica se a administradora está conectada (mostra atalhos de edição no site). */
export function useAdminSession() {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api<{ admin: boolean }>("/api/session", { signal: controller.signal })
      .then((session) => setAdmin(session.admin === true))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return admin;
}
