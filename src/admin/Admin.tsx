import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router";
import {
  categories,
  coverLimits,
  defaultHero,
  difficulties,
  photoLimits,
  ingredientFields,
  stepFields,
  webUrl,
  type Covers,
  type ImageLimits,
  type Recipe,
} from "../../shared/catalog";
import { api, ApiError, legacyCovers, loadCatalog, loadCovers } from "../api";
import { Photo } from "../Photo";
import { compressImage } from "./images";

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Não foi possível concluir a operação.";
type Pane = { type: "list" | "covers" } | { type: "recipe"; initial?: Recipe };

export function Admin() {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [catalog, setCatalog] = useState<Recipe[] | null>(null);
  const [pane, setPane] = useState<Pane>({ type: "list" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savedId, setSavedId] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    const controller = new AbortController();
    api<{ admin: boolean }>("/api/session", { signal: controller.signal })
      .then((session) => setAdmin(session.admin))
      .catch((error) => {
        if (controller.signal.aborted) return;
        setError(message(error));
        setAdmin(false);
      });
    return () => controller.abort();
  }, []);

  const [coverCategories, setCoverCategories] = useState<string[]>([]);
  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    loadCovers(controller.signal)
      .then(({ covers }) => setCoverCategories(categoryNames(covers)))
      .catch(() => {});
    return () => controller.abort();
  }, [admin]);

  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    loadCatalog(controller.signal)
      .then(setCatalog)
      .catch((error) => {
        if (!controller.signal.aborted) setError(message(error));
      });
    return () => controller.abort();
  }, [admin]);

  // Links do site público: /admin?nova=1 e /admin?editar=<id>
  useEffect(() => {
    if (!admin || !catalog) return;
    const edit = params.get("editar");
    if (params.has("nova")) setPane({ type: "recipe" });
    else if (edit) {
      const initial = catalog.find(({ id }) => id === edit);
      if (initial) setPane({ type: "recipe", initial });
    } else return;
    setParams(new URLSearchParams(), { replace: true });
  }, [admin, catalog, params, setParams]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      return true;
    } catch (error) {
      setError(message(error));
      if (admin && error instanceof ApiError && error.status === 401) {
        setAdmin(false);
        setCatalog(null);
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { password } = Object.fromEntries(new FormData(form));
    await run(async () => {
      await api("/api/login", { method: "POST", body: JSON.stringify({ password }) });
      const { admin } = await api<{ admin: boolean }>("/api/session");
      if (!admin)
        throw new Error(
          "A sessão não foi reconhecida. Verifique se o site está em HTTPS e se os cookies estão permitidos.",
        );
      form.reset();
      setAdmin(true);
    });
  }

  async function saveRecipe(recipe: Recipe) {
    await run(async () => {
      const saved = await api<Recipe>("/api/recipes", {
        method: "POST",
        body: JSON.stringify(recipe),
      });
      setCatalog((current) =>
        [saved, ...(current || []).filter(({ id }) => id !== saved.id)].sort((a, b) =>
          (b.createdAt || "").localeCompare(a.createdAt || ""),
        ),
      );
      clearDraft();
      setPane({ type: "list" });
      setSavedId(saved.id);
      setNotice(`“${saved.name}” foi salva no caderno.`);
      window.scrollTo(0, 0);
    });
  }

  async function removeRecipe(recipe: Recipe) {
    setConfirmDelete("");
    await run(async () => {
      await api(`/api/recipes/${encodeURIComponent(recipe.id)}`, { method: "DELETE" });
      setCatalog((current) => (current || []).filter(({ id }) => id !== recipe.id));
      setSavedId("");
      setNotice(`“${recipe.name}” foi excluída.`);
    });
  }

  const open = (next: Pane) => {
    setError("");
    setNotice("");
    setSavedId("");
    setConfirmDelete("");
    setPane(next);
    window.scrollTo(0, 0);
  };
  const back = () => open({ type: "list" });

  const knownCategories = [
    ...new Set([
      ...categories,
      ...coverCategories,
      ...(catalog || []).map(({ category }) => category).filter(Boolean),
    ]),
  ];

  return (
    <div className="app-shell">
      <header className="site-header">
        <Link className="brand" to="/">
          <span className="brand-mark">R</span>
          <span>
            <b>The Recipe Book</b>
            <small>cozinhar & compartilhar</small>
          </span>
        </Link>
        <div className="admin-header-actions">
          <Link className="text-button" to="/">
            Ver site
          </Link>
          {admin && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api("/api/logout", { method: "POST" });
                  setAdmin(false);
                  setCatalog(null);
                  setPane({ type: "list" });
                })
              }
            >
              Sair
            </button>
          )}
        </div>
      </header>
      <main className="section listing-page admin-page">
        <div className="page-heading">
          <span className="eyebrow">{admin ? "Minha cozinha" : "The Recipe Book"}</span>
          <h1>
            {!admin
              ? "Entrar"
              : pane.type === "covers"
                ? "Fotos e categorias"
                : pane.type === "recipe"
                  ? pane.initial
                    ? "Editar receita"
                    : "Nova receita"
                  : "Minhas receitas"}
          </h1>
        </div>
        {error && (
          <p className="catalog-status admin-alert" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="catalog-status admin-notice" role="status">
            {notice}
            {savedId && (
              <Link className="text-button" to={`/receitas/${encodeURIComponent(savedId)}`}>
                Ver receita
              </Link>
            )}
          </p>
        )}
        {admin === null ? (
          <p role="status">Verificando sessão…</p>
        ) : !admin ? (
          <form className="admin-panel admin-login" onSubmit={login}>
            <p className="admin-hint">
              Entre para cadastrar, editar e fotografar as receitas do caderno. Você continua
              conectada neste aparelho por 7 dias, ou até tocar em <b>Sair</b>.
            </p>
            <label>
              Senha
              <span className="password-field">
                <input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  autoFocus
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                >
                  {showPassword ? "Ocultar" : "Mostrar"}
                </button>
              </span>
            </label>
            <button className="primary-button" disabled={busy}>
              {busy ? "Entrando…" : "Entrar"}
            </button>
          </form>
        ) : pane.type === "recipe" ? (
          <RecipeForm
            key={pane.initial?.id || "nova"}
            initial={pane.initial}
            knownCategories={knownCategories}
            busy={busy}
            onSave={saveRecipe}
            onBack={back}
          />
        ) : pane.type === "covers" ? (
          <CoverForm
            busy={busy}
            recipeCategories={(catalog || []).map(({ category }) => category).filter(Boolean)}
            recipes={catalog || []}
            onBack={back}
            onSave={(covers) =>
              run(async () => {
                await api("/api/settings", { method: "PUT", body: JSON.stringify({ covers }) });
                setCoverCategories(categoryNames(covers));
              })
            }
          />
        ) : (
          <>
            <div className="admin-actions admin-home-actions">
              <button
                className="primary-button"
                disabled={!catalog || busy}
                onClick={() => open({ type: "recipe" })}
              >
                + Nova receita
              </button>
              <button
                className="text-button"
                disabled={busy}
                onClick={() => open({ type: "covers" })}
              >
                Fotos e categorias
              </button>
            </div>
            {catalog && (
              <section className="admin-panel admin-list" aria-label="Receitas cadastradas">
                {!catalog.length && <p>Nenhuma receita cadastrada ainda.</p>}
                {catalog.map((recipe) => (
                  <article className="admin-list-item" key={recipe.id}>
                    <span className="admin-thumb">
                      <Photo src={recipe.image} alt="" />
                    </span>
                    <span className="admin-list-name">
                      <Link to={`/receitas/${encodeURIComponent(recipe.id)}`}>{recipe.name}</Link>
                      <small>{recipe.category}</small>
                    </span>
                    {confirmDelete === recipe.id ? (
                      <span className="admin-confirm" role="group" aria-label="Confirmar exclusão">
                        <span>Excluir de vez?</span>
                        <button
                          className="danger-button"
                          disabled={busy}
                          onClick={() => void removeRecipe(recipe)}
                        >
                          Sim, excluir
                        </button>
                        <button className="text-button" onClick={() => setConfirmDelete("")}>
                          Não
                        </button>
                      </span>
                    ) : (
                      <span className="admin-item-actions">
                        <button
                          className="pill-button"
                          disabled={busy}
                          onClick={() => open({ type: "recipe", initial: recipe })}
                        >
                          Editar
                        </button>
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => setConfirmDelete(recipe.id)}
                        >
                          Excluir
                        </button>
                      </span>
                    )}
                  </article>
                ))}
              </section>
            )}
            {!catalog && !error && <p role="status">Carregando receitas…</p>}
          </>
        )}
      </main>
    </div>
  );
}

function ImageField({
  label,
  value,
  onChange,
  onProcessing,
  large = false,
  limits = photoLimits,
  fallback,
}: {
  label: string;
  value?: string;
  onChange: (value: string) => void;
  onProcessing: (change: number) => void;
  large?: boolean;
  limits?: ImageLimits;
  /** Foto mostrada quando nenhuma foi escolhida (a padrão do site). */
  fallback?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  async function take(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    onProcessing(1);
    try {
      onChange(await compressImage(file, limits));
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
      onProcessing(-1);
    }
  }
  return (
    <div className={`admin-image-field ${large ? "large" : ""}`}>
      <span className="image-label">{label}</span>
      <label
        className={`photo-drop ${value || fallback ? "has-photo" : ""} ${dragging ? "dragging" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void take(event.dataTransfer.files?.[0]);
        }}
      >
        {value || fallback ? (
          <Photo src={value || fallback} alt="" />
        ) : (
          <span className="photo-empty">
            <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true">
              <path
                d="M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
            <b>{busy ? "Preparando foto…" : "Adicionar foto"}</b>
            <small>Toque para tirar ou escolher uma foto</small>
          </span>
        )}
        {(value || fallback) && busy && <span className="photo-busy">Preparando foto…</span>}
        <input
          className="visually-hidden"
          type="file"
          accept="image/*"
          disabled={busy}
          aria-label={value ? `Trocar ${label.toLowerCase()}` : `Adicionar ${label.toLowerCase()}`}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            void take(file);
          }}
        />
      </label>
      {!value && fallback && (
        <div className="photo-tools">
          <span>Foto padrão do site · toque para trocar</span>
        </div>
      )}
      {value && (
        <div className="photo-tools">
          <span>Toque na foto para trocar</span>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => {
              setError("");
              onChange("");
            }}
          >
            Remover
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

const blankIngredient = { qty: "", unit: "", name: "" };
const blankStep = { title: "", text: "" };
const newCategory = "__nova__";
const draftKey = "recipe-admin-draft";
type Draft = {
  fields: Record<string, string>;
  ingredients: { qty: string; unit: string; name: string }[];
  steps: { title: string; text: string }[];
  image: string;
  gallery: { gal1: string; gal2: string };
};
function readDraft(): Draft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey) || "null");
    return draft && typeof draft === "object" && draft.fields ? draft : null;
  } catch {
    return null;
  }
}
function clearDraft() {
  try {
    localStorage.removeItem(draftKey);
  } catch {}
}

function quantity(value: string) {
  const [amount, divisor] = value.replace(",", ".").split("/").map(Number);
  return Number.isFinite(amount) && (divisor === undefined || divisor > 0)
    ? amount / (divisor ?? 1)
    : 0;
}

function RecipeForm({
  initial,
  knownCategories,
  busy,
  onSave,
  onBack,
}: {
  initial?: Recipe;
  knownCategories: string[];
  busy: boolean;
  onSave: (recipe: Recipe) => Promise<void>;
  onBack: () => void;
}) {
  // Uma receita nova retoma o rascunho guardado neste aparelho, se houver.
  const [draft] = useState(() => (initial ? null : readDraft()));
  const [restored, setRestored] = useState(!!draft);
  const value = (name: string, fallback: unknown = "") =>
    draft?.fields[name] ?? String(fallback ?? "");

  const [ingredients, setIngredients] = useState(
    () =>
      draft?.ingredients ||
      (initial?.ingredients || [])
        .map(ingredientFields)
        .map((item) => ({ ...item, qty: item.qty ? String(item.qty).replace(".", ",") : "" })),
  );
  const [steps, setSteps] = useState(() => draft?.steps || (initial?.steps || []).map(stepFields));
  const [image, setImage] = useState(draft?.image ?? initial?.image ?? "");
  const [gallery, setGallery] = useState(
    draft?.gallery || { gal1: initial?.media?.gal1 || "", gal2: initial?.media?.gal2 || "" },
  );
  const categoryOptions = [
    ...new Set([...knownCategories, ...(initial?.category ? [initial.category] : [])]),
  ];
  const [category, setCategory] = useState(() => value("category", initial?.category));
  const [pending, setPending] = useState(0);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const onProcessing = (delta: number) => setPending((count) => count + delta);
  const rows = ingredients.length ? ingredients : [blankIngredient];
  const stepRows = steps.length ? steps : [blankStep];

  function saveDraft() {
    if (initial || !form.current) return;
    const fields: Record<string, string> = {};
    for (const [key, entry] of new FormData(form.current))
      if (typeof entry === "string") fields[key] = entry;
    const empty =
      !Object.entries(fields).some(
        ([key, v]) => v.trim() && !["difficulty", "prepTime", "cookTime", "yield"].includes(key),
      ) &&
      !image &&
      !ingredients.some((i) => i.name.trim()) &&
      !steps.some((s) => s.text.trim());
    try {
      if (empty) localStorage.removeItem(draftKey);
      else
        localStorage.setItem(
          draftKey,
          JSON.stringify({ fields, ingredients, steps, image, gallery } satisfies Draft),
        );
    } catch {}
  }
  useEffect(saveDraft, [ingredients, steps, image, gallery, category]);

  function discardDraft() {
    clearDraft();
    setRestored(false);
    form.current?.reset();
    setIngredients([]);
    setSteps([]);
    setImage("");
    setGallery({ gal1: "", gal2: "" });
    setCategory("");
  }

  // Enter num campo de texto não envia o formulário; no último ingrediente, cria uma linha nova.
  function keyDown(event: KeyboardEvent<HTMLFormElement>) {
    const target = event.target as HTMLElement;
    if (event.key !== "Enter" || target.tagName !== "INPUT") return;
    event.preventDefault();
    const row = target.closest(".ingredient-row");
    if (row && !row.nextElementSibling?.classList.contains("ingredient-row")) {
      setIngredients((old) => [...(old.length ? old : [blankIngredient]), blankIngredient]);
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLInputElement>(".ingredient-row:last-of-type input")
          ?.focus(),
      );
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending) return;
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) || "").trim();
    const name = field("name");
    const chosen = category === newCategory ? field("newCategory") : category;
    const url = field("inspirationUrl");
    const video = field("video");
    const savedIngredients = ingredients
      .filter((item) => item.name.trim())
      .map((item) => ({ qty: quantity(item.qty), unit: item.unit.trim(), name: item.name.trim() }));
    const savedSteps = steps
      .filter((item) => item.text.trim())
      .map((item, i) => ({ title: item.title.trim() || `Etapa ${i + 1}`, text: item.text.trim() }));
    const missing = [
      !name && "o nome",
      !chosen && "a categoria",
      !savedIngredients.length && "pelo menos um ingrediente",
      !savedSteps.length && "pelo menos uma etapa do preparo",
    ].filter(Boolean);
    if (missing.length) {
      setError(`Falta preencher ${missing.join(", ").replace(/, ([^,]*)$/, " e $1")}.`);
      return;
    }
    if ((url && !webUrl(url)) || (video && !webUrl(video))) {
      setError("Os links precisam começar com http:// ou https://.");
      return;
    }
    setError("");
    const site = field("inspirationSite");
    const recipeName = field("inspirationName");
    await onSave({
      ...initial,
      id: initial?.id || crypto.randomUUID(),
      custom: true,
      name,
      description: field("description"),
      category: chosen,
      difficulty: field("difficulty"),
      createdAt: initial?.createdAt || new Date().toISOString().slice(0, 10),
      prepTime: Number(field("prepTime")) || 0,
      cookTime: Number(field("cookTime")) || 0,
      yield: Number(field("yield")) || 1,
      image: image || undefined,
      ingredients: savedIngredients,
      steps: savedSteps,
      tips: field("tips")
        .split("\n")
        .map((tip) => tip.trim())
        .filter(Boolean),
      media: { ...initial?.media, ...gallery, video },
      inspiration:
        url || site || recipeName ? { ...initial?.inspiration, url, site, recipeName } : undefined,
    });
  }

  const hasExtras =
    !!(initial?.tips?.length || initial?.inspiration || initial?.media?.gal1 || initial?.media?.gal2 || initial?.media?.video) ||
    !!(draft && (draft.fields.tips || draft.fields.inspirationUrl || draft.gallery.gal1));

  return (
    <form
      className="recipe-form"
      ref={form}
      onSubmit={submit}
      onInput={saveDraft}
      onKeyDown={keyDown}
      noValidate
    >
      {restored && (
        <p className="catalog-status admin-notice" role="status">
          Continuando o rascunho que ficou neste aparelho.
          <button type="button" className="text-button" onClick={discardDraft}>
            Começar do zero
          </button>
        </p>
      )}
      <fieldset disabled={busy} className="form-stack">
        <section className="form-card form-intro">
          <ImageField
            large
            label="Foto da receita"
            value={image}
            onChange={setImage}
            onProcessing={onProcessing}
          />
          <div className="form-grid">
            <label className="span-all">
              Nome da receita
              <input
                name="name"
                defaultValue={value("name", initial?.name)}
                placeholder="Ex.: Bolo de cenoura da vó"
                required
              />
            </label>
            <label className="span-all">
              Descrição curta
              <textarea
                name="description"
                rows={2}
                defaultValue={value("description", initial?.description)}
                placeholder="Uma frase que dê vontade de cozinhar"
              />
            </label>
            <label className="span-all">
              Categoria
              <select
                name="category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                required
              >
                <option value="" disabled>
                  Escolha uma categoria
                </option>
                {categoryOptions.map((name) => (
                  <option key={name}>{name}</option>
                ))}
                <option value={newCategory}>+ Criar nova categoria…</option>
              </select>
            </label>
            {category === newCategory && (
              <label className="span-all new-category">
                Nome da nova categoria
                <input
                  name="newCategory"
                  defaultValue={value("newCategory")}
                  placeholder="Ex.: Lanches"
                  autoFocus
                />
                <small>Ela aparece no site assim que a receita for salva.</small>
              </label>
            )}
            <label>
              Preparo
              <span className="unit-input">
                <input
                  name="prepTime"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  defaultValue={value("prepTime", initial?.prepTime ?? "")}
                  placeholder="0"
                />
                <span>min</span>
              </span>
            </label>
            <label>
              Forno/fogão
              <span className="unit-input">
                <input
                  name="cookTime"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  defaultValue={value("cookTime", initial?.cookTime ?? "")}
                  placeholder="0"
                />
                <span>min</span>
              </span>
            </label>
            <label>
              Rende
              <span className="unit-input">
                <input
                  name="yield"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  defaultValue={value("yield", initial?.yield || "")}
                  placeholder="4"
                />
                <span>porções</span>
              </span>
            </label>
            <label>
              Dificuldade
              <select name="difficulty" defaultValue={value("difficulty", initial?.difficulty || "Fácil")}>
                {difficulties.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section className="form-card">
          <h2>Ingredientes</h2>
          <div className="ingredient-head" aria-hidden="true">
            <span>Qtd.</span>
            <span>Medida</span>
            <span>Ingrediente</span>
          </div>
          {rows.map((row, index) => (
            <div className="ingredient-row" key={index}>
              {(
                [
                  ["qty", "Quantidade", "2", "decimal"],
                  ["unit", "Medida", "xícaras", "text"],
                  ["name", "Ingrediente", "farinha de trigo", "text"],
                ] as const
              ).map(([key, label, placeholder, inputMode]) => (
                <input
                  key={key}
                  className={`ing-${key}`}
                  aria-label={`${label} ${index + 1}`}
                  placeholder={placeholder}
                  inputMode={inputMode}
                  value={row[key]}
                  onChange={(event) => {
                    const v = event.target.value;
                    setIngredients((old) =>
                      (old.length ? old : [blankIngredient]).map((item, i) =>
                        i === index ? { ...item, [key]: v } : item,
                      ),
                    );
                  }}
                />
              ))}
              <button
                type="button"
                className="row-remove"
                aria-label={`Remover ingrediente ${index + 1}`}
                onClick={() => setIngredients((old) => old.filter((_, i) => i !== index))}
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="add-row"
            onClick={() =>
              setIngredients((old) => [...(old.length ? old : [blankIngredient]), blankIngredient])
            }
          >
            + Adicionar ingrediente
          </button>
        </section>

        <section className="form-card">
          <h2>Modo de preparo</h2>
          <ol className="step-list">
            {stepRows.map((row, index) => (
              <li className="step-row" key={index}>
                <span className="step-number" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="step-fields">
                  <input
                    aria-label={`Título da etapa ${index + 1} (opcional)`}
                    placeholder="Título (opcional), ex.: Massa"
                    value={row.title}
                    onChange={(event) => {
                      const title = event.target.value;
                      setSteps((old) =>
                        (old.length ? old : [blankStep]).map((item, i) =>
                          i === index ? { ...item, title } : item,
                        ),
                      );
                    }}
                  />
                  <textarea
                    aria-label={`Instruções da etapa ${index + 1}`}
                    placeholder="Descreva o que fazer nesta etapa"
                    rows={3}
                    value={row.text}
                    onChange={(event) => {
                      const text = event.target.value;
                      setSteps((old) =>
                        (old.length ? old : [blankStep]).map((item, i) =>
                          i === index ? { ...item, text } : item,
                        ),
                      );
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="row-remove"
                  aria-label={`Remover etapa ${index + 1}`}
                  onClick={() => setSteps((old) => old.filter((_, i) => i !== index))}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="add-row"
            onClick={() => setSteps((old) => [...(old.length ? old : [blankStep]), blankStep])}
          >
            + Adicionar etapa
          </button>
        </section>

        <details className="form-card form-extras" open={hasExtras}>
          <summary>
            <h2>Mais detalhes</h2>
            <small>Dicas, inspiração, outras fotos e vídeo — opcional</small>
          </summary>
          <div className="form-grid">
            <label className="span-all">
              Dicas (uma por linha)
              <textarea name="tips" rows={3} defaultValue={value("tips", initial?.tips?.join("\n"))} />
            </label>
            <label>
              Site de inspiração
              <input name="inspirationSite" defaultValue={value("inspirationSite", initial?.inspiration?.site)} />
            </label>
            <label>
              Nome da receita original
              <input
                name="inspirationName"
                defaultValue={value("inspirationName", initial?.inspiration?.recipeName)}
              />
            </label>
            <label className="span-all">
              Link de inspiração
              <input
                type="url"
                inputMode="url"
                name="inspirationUrl"
                placeholder="https://"
                defaultValue={value("inspirationUrl", initial?.inspiration?.url)}
              />
            </label>
            {(["gal1", "gal2"] as const).map((key, index) => (
              <ImageField
                key={key}
                label={`Foto extra ${index + 1}`}
                value={gallery[key]}
                onChange={(v) => setGallery((current) => ({ ...current, [key]: v }))}
                onProcessing={onProcessing}
              />
            ))}
            <label className="span-all">
              Link do vídeo
              <input
                type="url"
                inputMode="url"
                name="video"
                placeholder="https://"
                defaultValue={value("video", initial?.media?.video)}
              />
            </label>
          </div>
        </details>
      </fieldset>

      <div className="save-bar">
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <p className="save-hint">
            {pending ? "Preparando foto…" : initial ? "As mudanças só valem depois de salvar." : "O rascunho fica guardado neste aparelho."}
          </p>
        )}
        <div>
          <button type="button" className="text-button" onClick={onBack} disabled={busy || !!pending}>
            Cancelar
          </button>
          <button className="primary-button" disabled={busy || !!pending}>
            {busy ? "Salvando…" : "Salvar receita"}
          </button>
        </div>
      </div>
    </form>
  );
}

const legacyName = (name: string) => (name === "Bolos e tortas" ? "Bolos e Recheios" : name);
/** Categorias guardadas nas capas (inclusive as criadas sem receita). */
function categoryNames(covers: Covers) {
  return Object.keys(covers.cats || {}).map(legacyName);
}

function CoverForm({
  busy,
  recipeCategories,
  recipes,
  onSave,
  onBack,
}: {
  busy: boolean;
  recipeCategories: string[];
  recipes: Recipe[];
  onSave: (covers: Covers) => Promise<boolean>;
  onBack: () => void;
}) {
  const [covers, setCovers] = useState<Covers | null>(null);
  const [imported, setImported] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [confirmRemove, setConfirmRemove] = useState("");
  const onProcessing = (delta: number) => setPending((count) => count + delta);
  const change = (update: (old: Covers | null) => Covers) => {
    setCovers(update);
    setDirty(true);
    setSaved(false);
  };
  useEffect(() => {
    const controller = new AbortController();
    loadCovers(controller.signal)
      .then(({ covers, configured }) => {
        const legacy = !configured ? legacyCovers() : undefined;
        setImported(!!legacy);
        setCovers(legacy || covers);
        if (legacy) setDirty(true);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(message(error));
      });
    return () => controller.abort();
  }, []);

  async function save(next: Covers) {
    if (await onSave(next)) {
      setCovers(next);
      setImported(false);
      setDirty(false);
      setSaved(true);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!covers || pending || busy) return;
    setError("");
    if (!imported) {
      await save(covers);
      return;
    }
    // Old browser-only photos must meet the same limits before their first D1 write.
    onProcessing(1);
    const compact = async (src: string | undefined, label: string, limits = coverLimits) => {
      if (!src) return src;
      if (src.startsWith("data:image/")) {
        try {
          return await compressImage(await (await fetch(src)).blob(), limits);
        } catch {}
      }
      throw new Error(`Selecione uma nova foto ou remova a capa antiga: ${label}.`);
    };
    try {
      const hero = await compact(covers.hero, "Página inicial", photoLimits);
      const cats: Record<string, string> = {};
      for (const [name, src] of Object.entries(covers.cats || {})) {
        cats[name] = (await compact(src, name)) || "";
      }
      await save({ ...covers, hero, cats });
    } catch (error) {
      setError(message(error));
    } finally {
      onProcessing(-1);
    }
  }

  const fixed = new Set<string>(categories);
  const withRecipes = new Set(recipeCategories);
  const coverCategories = [
    ...new Set([...categories, ...recipeCategories, ...categoryNames(covers || {})]),
  ];
  const exists = (name: string) =>
    coverCategories.some((item) => item.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"));

  function addCategory() {
    const name = newName.trim().replace(/\s+/g, " ");
    if (!name) return setError("Escreva o nome da nova categoria.");
    if (exists(name)) return setError(`A categoria “${name}” já existe.`);
    setError("");
    change((old) => ({ ...old, cats: { ...old?.cats, [name]: "" } }));
    setNewName("");
    setAdding(false);
    requestAnimationFrame(() =>
      document
        .querySelector(`[data-category="${CSS.escape(name)}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  }

  function removeCategory(name: string) {
    setConfirmRemove("");
    change((old) => {
      const cats = { ...old?.cats };
      delete cats[name];
      return { ...old, cats };
    });
  }

  return (
    <form className="recipe-form" onSubmit={submit} noValidate>
      {!covers ? (
        <p role={error ? "alert" : "status"}>{error || "Carregando fotos…"}</p>
      ) : (
        <fieldset className="form-stack" disabled={busy}>
          <section className="form-card">
            <h2>Página inicial</h2>
            <div className="cover-home">
              <ImageField
                large
                label="Foto principal"
                value={covers.hero}
                fallback={defaultHero}
                onChange={(hero) => change((old) => ({ ...old, hero }))}
                onProcessing={onProcessing}
              />
              <div className="featured-pick">
                <label>
                  Receita do cartão “Do caderno”
                  <select
                    value={recipes.some(({ id }) => id === covers.featured) ? covers.featured : ""}
                    onChange={(event) =>
                      change((old) => ({ ...old, featured: event.target.value || undefined }))
                    }
                  >
                    <option value="">Automático: a receita mais recente</option>
                    {[...recipes]
                      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
                      .map((recipe) => (
                        <option key={recipe.id} value={recipe.id}>
                          {recipe.name}
                        </option>
                      ))}
                  </select>
                </label>
                {(() => {
                  const pick = recipes.find(({ id }) => id === covers.featured) || recipes[0];
                  return (
                    pick && (
                      <div className="featured-preview" aria-label="Como aparece no início">
                        <small>Do caderno</small>
                        <strong>{pick.name}</strong>
                        <span>{(Number(pick.prepTime) || 0) + (Number(pick.cookTime) || 0)} minutos</span>
                      </div>
                    )
                  );
                })()}
                <p className="admin-hint">
                  É o cartão que fica sobre a foto principal. Tocar nele abre a receita.
                </p>
              </div>
            </div>
          </section>
          <section className="form-card">
            <div className="cover-heading">
              <h2>Categorias</h2>
              {!adding && (
                <button type="button" className="pill-button" onClick={() => setAdding(true)}>
                  + Adicionar nova categoria
                </button>
              )}
            </div>
            {adding && (
              <div className="new-category add-category">
                <label>
                  Nome da nova categoria
                  <input
                    value={newName}
                    maxLength={40}
                    placeholder="Ex.: Lanches"
                    autoFocus
                    onChange={(event) => setNewName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addCategory();
                      }
                    }}
                  />
                </label>
                <div>
                  <button type="button" className="primary-button" onClick={addCategory}>
                    Adicionar
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setAdding(false);
                      setNewName("");
                      setError("");
                    }}
                  >
                    Cancelar
                  </button>
                </div>
                <small>Depois escolha uma foto para ela e toque em Salvar.</small>
              </div>
            )}
            <div className="cover-grid">
              {coverCategories.map((name) => {
                const custom = !fixed.has(name) && !withRecipes.has(name);
                return (
                  <div className="cover-item" key={name} data-category={name}>
                    <ImageField
                      label={name}
                      limits={coverLimits}
                      value={
                        covers.cats?.[name] ||
                        (name === "Bolos e Recheios" ? covers.cats?.["Bolos e tortas"] : undefined)
                      }
                      onChange={(image) =>
                        change((old) => {
                          const cats = { ...old?.cats, [name]: image };
                          if (name === "Bolos e Recheios") delete cats["Bolos e tortas"];
                          return { ...old, cats };
                        })
                      }
                      onProcessing={onProcessing}
                    />
                    {custom &&
                      (confirmRemove === name ? (
                        <span className="admin-confirm">
                          <button
                            type="button"
                            className="danger-button"
                            onClick={() => removeCategory(name)}
                          >
                            Remover
                          </button>
                          <button
                            type="button"
                            className="text-button"
                            onClick={() => setConfirmRemove("")}
                          >
                            Não
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="text-button remove-category"
                          onClick={() => setConfirmRemove(name)}
                        >
                          Remover categoria
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>
          </section>
        </fieldset>
      )}
      <div className="save-bar">
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <p className={saved ? "save-done" : "save-hint"} role="status">
            {pending
              ? "Preparando foto…"
              : busy
                ? "Salvando…"
                : dirty
                  ? "Você tem alterações não salvas."
                  : saved
                    ? "Tudo salvo ✓"
                    : "Troque as fotos ou crie categorias e toque em Salvar."}
          </p>
        )}
        <div>
          <button type="button" className="text-button" onClick={onBack} disabled={busy || !!pending}>
            Voltar
          </button>
          <button className="primary-button" disabled={!covers || busy || !!pending || !dirty}>
            {busy ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </form>
  );
}
