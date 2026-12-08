import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import {
  categories,
  defaultHero,
  difficulties,
  ingredientFields,
  stepFields,
  totalTime,
  webUrl,
  type Recipe,
} from "../shared/catalog";
import { useAdminSession, useCatalog } from "./api";
import { Photo } from "./Photo";
import { useInstallPrompt } from "./install";

type View = "home" | "recipes" | "categories" | "favorites" | "detail" | "missing";
const paths = {
  home: "/",
  recipes: "/receitas",
  categories: "/categorias",
  favorites: "/favoritos",
};
type Navigation = keyof typeof paths;
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
const favoritesKey = "favoritos";
const homeCategories = ["Massas", "Bolos e Recheios", "Saladas", "Frango", "Pães", "Sobremesas"];

function loadFavorites() {
  const ids = new Set<string>();
  for (const key of [favoritesKey, "recipe-favorites"]) {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(value)) for (const id of value) if (typeof id === "string") ids.add(id);
    } catch {}
  }
  return [...ids];
}

function Icon({
  name,
  size = 20,
}: {
  name:
    | "search"
    | "heart"
    | "clock"
    | "arrow"
    | "chevron"
    | "menu"
    | "close"
    | "users"
    | "print"
    | "share";
  size?: number;
}) {
  const paths: Record<string, React.ReactNode> = {
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    heart: (
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    arrow: (
      <>
        <path d="M5 12h14" />
        <path d="m14 7 5 5-5 5" />
      </>
    ),
    chevron: <path d="m9 18 6-6-6-6" />,
    share: (
      <>
        <circle cx="18" cy="5" r="2.5" />
        <circle cx="6" cy="12" r="2.5" />
        <circle cx="18" cy="19" r="2.5" />
        <path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4" />
      </>
    ),
    menu: (
      <>
        <path d="M4 7h16M4 12h16M4 17h16" />
      </>
    ),
    close: (
      <>
        <path d="m6 6 12 12M18 6 6 18" />
      </>
    ),
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    print: (
      <>
        <path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
        <path d="M6 14h12v8H6z" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function RecipeCard({
  recipe,
  favorite,
  onFavorite,
  onOpen,
}: {
  recipe: Recipe;
  favorite: boolean;
  onFavorite: () => void;
  onOpen: () => void;
}) {
  return (
    <article className="recipe-card">
      <button
        className={`favorite ${favorite ? "is-favorite" : ""}`}
        onClick={onFavorite}
        aria-label={favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
      >
        <Icon name="heart" size={19} />
      </button>
      <button className="card-main" onClick={onOpen}>
        <div className="card-image-wrap">
          <Photo src={recipe.image} alt="" className="card-image" />
        </div>
        <div className="card-copy">
          <span className="card-category">{recipe.category}</span>
          <h3>{recipe.name}</h3>
          <p>{recipe.description}</p>
          <div className="card-meta">
            <span>
              <Icon name="clock" size={16} /> {totalTime(recipe)} min
            </span>
            <span>{recipe.difficulty}</span>
          </div>
        </div>
      </button>
    </article>
  );
}

export default function App({ view }: { view: View }) {
  const go = useNavigate();
  const { pathname } = useLocation();
  const { id } = useParams();
  const [filters, setFilters] = useSearchParams();
  const { recipes: catalog, covers, catalogError } = useCatalog();
  const recipes = catalog || [];
  const selected = recipes.find((recipe) => recipe.id === id);
  const featured = recipes.find(({ id }) => id === covers.featured) || recipes[0];
  const allCategories = [
    ...new Set([
      ...categories,
      // categorias criadas em "Fotos e categorias", mesmo antes de terem receitas
      ...Object.keys(covers.cats || {}).map((name) =>
        name === "Bolos e tortas" ? "Bolos e Recheios" : name,
      ),
      ...recipes.map(({ category }) => category).filter(Boolean),
    ]),
  ];
  // Início: categorias com receitas, da mais recente para a mais antiga (o catálogo já vem
  // nessa ordem), completadas com as categorias de destaque até somar 6.
  const startCategories = [
    ...new Set([...recipes.map(({ category }) => category).filter(Boolean), ...homeCategories]),
  ].slice(0, 6);
  const categoryImage = (name: string) =>
    covers.cats?.[name] ||
    (name === "Bolos e Recheios" ? covers.cats?.["Bolos e tortas"] : undefined) ||
    recipes.find((recipe) => recipe.category === name && recipe.image)?.image;
  const query = filters.get("q") || "";
  const category = filters.get("categoria") || "";
  const [time, difficulty, order] = ["tempo", "dificuldade", "ordem"].map(
    (key) => filters.get(key) || "",
  );
  const setFilter = (key: string, value: string) =>
    setFilters(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const [menuOpen, setMenuOpen] = useState(false);
  const installApp = useInstallPrompt();
  const admin = useAdminSession();
  const [installHelp, setInstallHelp] = useState(false);
  const startInstall = () => {
    setMenuOpen(false);
    if (installApp.needsInstructions) setInstallHelp(true);
    else void installApp.install();
  };
  const [favorites, setFavorites] = useState(loadFavorites);
  useEffect(() => {
    try {
      localStorage.setItem(favoritesKey, JSON.stringify(favorites));
      localStorage.removeItem("recipe-favorites");
    } catch {}
  }, [favorites]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const toggleFavorite = (id: string) =>
    setFavorites((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  const navigate = (next: Navigation) => {
    void go(paths[next]);
    setMenuOpen(false);
  };
  const openRecipe = (recipe: Recipe) => {
    void go(`/receitas/${encodeURIComponent(recipe.id)}`);
  };
  const openCategory = (name: string) => {
    void go({
      pathname: paths.recipes,
      search: new URLSearchParams({ categoria: name }).toString(),
    });
  };
  const term = normalize(query.trim());
  const filtered = recipes.filter(
    (recipe) =>
      (!category || recipe.category === category) &&
      (!difficulty || recipe.difficulty === difficulty) &&
      (!time || totalTime(recipe) <= Number(time)) &&
      (!term ||
        normalize(
          [
            recipe.name,
            recipe.category,
            recipe.description,
            ...(recipe.ingredients || []).map((item) => ingredientFields(item).name),
          ].join(" "),
        ).includes(term)),
  );
  if (order === "alfabetica") filtered.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  const favoriteRecipes = recipes.filter((recipe) => favorites.includes(recipe.id));
  const catalogNotice = !catalog && (
    <p className="catalog-status" role={catalogError ? "alert" : "status"}>
      {catalogError || "Carregando receitas…"}
    </p>
  );
  const navItems: [string, Navigation][] = [
    ["Início", "home"],
    ["Receitas", "recipes"],
    ["Categorias", "categories"],
    ["Favoritos", "favorites"],
  ];

  return (
    <div className="app-shell">
      <header className="site-header">
        <button className="brand" onClick={() => navigate("home")} aria-label="Ir para o início">
          <span className="brand-mark">R</span>
          <span>
            <b>The Recipe Book</b>
            <small>cozinhar & compartilhar</small>
          </span>
        </button>
        <nav className={`nav ${menuOpen ? "nav-open" : ""}`} aria-label="Navegação principal">
          {navItems.map(([label, target]) => (
            <button
              key={target}
              className={
                view === target || (target === "recipes" && view === "detail") ? "active" : ""
              }
              onClick={() => navigate(target)}
            >
              {label}
              {target === "favorites" && favoriteRecipes.length > 0 && (
                <span className="nav-count">{favoriteRecipes.length}</span>
              )}
            </button>
          ))}
          <button
            className={`admin-link ${admin ? "admin-link-on" : ""}`}
            onClick={() => {
              setMenuOpen(false);
              void go(admin ? "/admin?nova=1" : "/admin");
            }}
          >
            {admin ? "+ Nova receita" : "Entrar"}
          </button>
          {admin && (
            <button
              onClick={() => {
                setMenuOpen(false);
                void go("/admin");
              }}
            >
              Minhas receitas
            </button>
          )}
          {installApp.available && (
            <button className="install-button" onClick={startInstall}>
              Instalar app
            </button>
          )}
        </nav>
        <div className="header-actions">
          <button
            className="round-button desktop-search"
            onClick={() => navigate("recipes")}
            aria-label="Buscar"
          >
            <Icon name="search" />
          </button>
          <button
            className="round-button menu-button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
            aria-expanded={menuOpen}
          >
            <Icon name={menuOpen ? "close" : "menu"} />
          </button>
        </div>
      </header>

      {installHelp && (
        <div className="install-help" role="dialog" aria-modal="true" aria-labelledby="install-title"
          onClick={(event) => event.target === event.currentTarget && setInstallHelp(false)}>
          <div className="install-card">
            <h2 id="install-title">Instalar no iPhone ou iPad</h2>
            <ol>
              <li>
                Toque em <b>Compartilhar</b> (o quadrado com a seta para cima) na barra do navegador.
              </li>
              <li>
                Escolha <b>Adicionar à Tela de Início</b>.
              </li>
              <li>
                Toque em <b>Adicionar</b>. O ícone do caderno aparece junto aos outros apps.
              </li>
            </ol>
            <button className="primary-button" onClick={() => setInstallHelp(false)} autoFocus>
              Entendi
            </button>
          </div>
        </div>
      )}

      {view === "home" && (
        <main>
          <section className="hero section">
            <div className="hero-copy">
              <span className="eyebrow">Cozinha afetiva, todos os dias</span>
              <h1>
                Receitas que
                <br />
                abraçam a <em>mesa.</em>
              </h1>
              <p>
                Pratos descomplicados, ingredientes de verdade e histórias para saborear sem pressa.
              </p>
              <div className="hero-actions">
                <button className="primary-button" onClick={() => navigate("recipes")}>
                  Explorar receitas <Icon name="arrow" />
                </button>
                <button className="text-button" onClick={() => openCategory("Sobremesas")}>
                  Ver receitas doces
                </button>
              </div>
              {catalog && (
                <div className="hero-note">
                  <span>{recipes.length}</span>
                  <p>{recipes.length === 1 ? "receita" : "receitas"} no caderno</p>
                </div>
              )}
            </div>
            <div className="hero-visual">
              <div className="sun-shape" />
              <img
                src={covers.hero || defaultHero}
                alt=""
                onError={(event) => {
                  const image = event.currentTarget;
                  if (!image.src.endsWith(defaultHero)) image.src = defaultHero;
                }}
              />
              {featured && (
                <button className="hero-tag" onClick={() => openRecipe(featured)}>
                  <small>Do caderno</small>
                  <strong>{featured.name}</strong>
                  <span>
                    <Icon name="clock" size={15} /> {totalTime(featured)} minutos
                  </span>
                </button>
              )}
            </div>
          </section>

          <section className="section categories-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Encontre sua inspiração</span>
                <h2>O que vamos cozinhar?</h2>
              </div>
              <button className="text-button" onClick={() => navigate("categories")}>
                Ver todas <Icon name="arrow" size={17} />
              </button>
            </div>
            <div className="category-row">
              {startCategories.map((name) => (
                <button className="category-card" key={name} onClick={() => openCategory(name)}>
                  <Photo src={categoryImage(name)} alt="" />
                  <span>{name}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="section recent-section">
            <div className="section-heading">
              <div>
                <span className="eyebrow">Novidades da cozinha</span>
                <h2>Receitas para experimentar</h2>
              </div>
              <button className="text-button" onClick={() => navigate("recipes")}>
                Todas as receitas <Icon name="arrow" size={17} />
              </button>
            </div>
            {catalogNotice}
            {catalog && !recipes.length && (
              <p className="catalog-status">Nenhuma receita publicada.</p>
            )}
            <div className="recipe-grid">
              {recipes.slice(0, 3).map((recipe) => (
                <RecipeCard
                  key={recipe.id}
                  recipe={recipe}
                  favorite={favorites.includes(recipe.id)}
                  onFavorite={() => toggleFavorite(recipe.id)}
                  onOpen={() => openRecipe(recipe)}
                />
              ))}
            </div>
          </section>

          <section className="manifesto">
            <span className="manifesto-kicker">Nossa cozinha</span>
            <blockquote>
              “Cozinhar é um jeito de dizer
              <br />
              <em>eu pensei em você.</em>”
            </blockquote>
            <p>Receitas possíveis para deixar os dias comuns um pouco mais gostosos.</p>
          </section>
        </main>
      )}

      {view === "recipes" && (
        <main className="section listing-page">
          <div className="page-heading">
            <span className="eyebrow">Nosso caderno</span>
            <h1>Todas as receitas</h1>
            <p>Escolha pelo desejo de hoje. O resto, a gente te ensina.</p>
          </div>
          <div className="search-bar">
            <Icon name="search" />
            <input
              value={query}
              onChange={(event) => setFilter("q", event.target.value)}
              placeholder="Busque por receita, ingrediente ou categoria..."
              aria-label="Buscar receitas"
              type="search"
            />
          </div>
          <div className="filter-row">
            {["", ...allCategories].map((name) => (
              <button
                key={name}
                className={category === name ? "active" : ""}
                onClick={() => setFilter("categoria", name)}
              >
                {name || "Todas"}
              </button>
            ))}
          </div>
          <div className="catalog-filters">
            <select
              aria-label="Tempo de preparo"
              value={time}
              onChange={(event) => setFilter("tempo", event.target.value)}
            >
              <option value="">Qualquer tempo</option>
              <option value="30">Até 30 min</option>
              <option value="60">Até 1 hora</option>
              <option value="120">Até 2 horas</option>
            </select>
            <select
              aria-label="Dificuldade"
              value={difficulty}
              onChange={(event) => setFilter("dificuldade", event.target.value)}
            >
              <option value="">Qualquer dificuldade</option>
              {difficulties.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
            <select
              aria-label="Ordenação"
              value={order}
              onChange={(event) => setFilter("ordem", event.target.value)}
            >
              <option value="">Mais recentes</option>
              <option value="alfabetica">Ordem alfabética</option>
            </select>
          </div>
          {catalogNotice}
          {catalog && (
            <p className="results-count">
              {filtered.length}{" "}
              {filtered.length === 1 ? "receita encontrada" : "receitas encontradas"}
            </p>
          )}
          {catalog &&
            (filtered.length ? (
              <div className="recipe-grid">
                {filtered.map((recipe) => (
                  <RecipeCard
                    key={recipe.id}
                    recipe={recipe}
                    favorite={favorites.includes(recipe.id)}
                    onFavorite={() => toggleFavorite(recipe.id)}
                    onOpen={() => openRecipe(recipe)}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span>R</span>
                <h2>Nenhuma receita por aqui</h2>
                <p>Tente buscar outro nome ou explorar uma nova categoria.</p>
                <button className="primary-button" onClick={() => setFilters({})}>
                  Limpar filtros
                </button>
              </div>
            ))}
        </main>
      )}

      {view === "categories" && (
        <main className="section listing-page">
          <div className="page-heading">
            <span className="eyebrow">Do seu jeito</span>
            <h1>Explore por categoria</h1>
            <p>Da massa fresca ao bolo de domingo, encontre o que combina com seu momento.</p>
          </div>
          <div className="category-grid">
            {allCategories.map((name) => (
              <button key={name} className="category-large" onClick={() => openCategory(name)}>
                <Photo src={categoryImage(name)} alt="" />
                <span>
                  {catalog && (
                    <small>{recipes.filter((r) => r.category === name).length} no caderno</small>
                  )}
                  <strong>{name}</strong>
                  <i>
                    <Icon name="arrow" />
                  </i>
                </span>
              </button>
            ))}
          </div>
        </main>
      )}

      {view === "favorites" && (
        <main className="section listing-page">
          <div className="page-heading">
            <span className="eyebrow">Seu caderno</span>
            <h1>Receitas favoritas</h1>
            <p>As receitas que você quer fazer de novo, todas no mesmo lugar.</p>
          </div>
          {catalogNotice}
          {catalog &&
            (favoriteRecipes.length ? (
              <div className="recipe-grid">
                {favoriteRecipes.map((recipe) => (
                  <RecipeCard
                    key={recipe.id}
                    recipe={recipe}
                    favorite
                    onFavorite={() => toggleFavorite(recipe.id)}
                    onOpen={() => openRecipe(recipe)}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span>R</span>
                <h2>Seu caderno está vazio</h2>
                <p>Toque no coração de uma receita para guardá-la aqui.</p>
                <button className="primary-button" onClick={() => navigate("recipes")}>
                  Explorar receitas <Icon name="arrow" />
                </button>
              </div>
            ))}
        </main>
      )}

      {view === "detail" &&
        (selected ? (
          <RecipeDetail
            key={selected.id}
            recipe={selected}
            favorite={favorites.includes(selected.id)}
            onFavorite={() => toggleFavorite(selected.id)}
            onBack={() => navigate("recipes")}
            onEdit={
              admin ? () => void go(`/admin?editar=${encodeURIComponent(selected.id)}`) : undefined
            }
          />
        ) : (
          <main className="section listing-page">
            {catalogNotice || <p>Receita não encontrada.</p>}
          </main>
        ))}

      {view === "missing" && (
        <main className="section listing-page">
          <div className="empty-state">
            <h1>Página não encontrada</h1>
            <button className="primary-button" onClick={() => navigate("home")}>
              Voltar ao início
            </button>
          </div>
        </main>
      )}

      <footer>
        <button className="brand footer-brand" onClick={() => navigate("home")}>
          <span className="brand-mark">R</span>
          <span>
            <b>The Recipe Book</b>
            <small>cozinhar & compartilhar</small>
          </span>
        </button>
        <p>Receitas possíveis, memórias à mesa.</p>
        <span>Feito para quem acredita que comida aproxima.</span>
      </footer>
    </div>
  );
}

function RecipeDetail({
  recipe,
  favorite,
  onFavorite,
  onBack,
  onEdit,
}: {
  recipe: Recipe;
  favorite: boolean;
  onFavorite: () => void;
  onBack: () => void;
  onEdit?: () => void;
}) {
  const baseServings = Math.max(1, Number(recipe.yield) || 1);
  const [servings, setServings] = useState(baseServings);
  const [checked, setChecked] = useState<number[]>([]);
  const [completed, setCompleted] = useState<number[]>([]);
  const inspirationUrl = webUrl(recipe.inspiration?.url);
  const videoLink = webUrl(recipe.media?.video);
  const videoFile = webUrl(recipe.media?.videoUrl);
  const [shareNote, setShareNote] = useState("");
  async function share() {
    const url = `${location.origin}/receitas/${encodeURIComponent(recipe.id)}`;
    const data = { title: recipe.name, text: `${recipe.name} — The Recipe Book`, url };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareNote("Link copiado. É só colar no WhatsApp ou onde quiser.");
    } catch {
      setShareNote(`Copie o link: ${url}`);
    }
    window.setTimeout(() => setShareNote(""), 6000);
  }

  return (
    <main className="detail-page">
      <button className="back-button" onClick={onBack}>
        <Icon name="chevron" size={17} /> Voltar às receitas
      </button>
      <section className="detail-hero">
        <div className="detail-image">
          <Photo src={recipe.image} alt={recipe.name} />
        </div>
        <div className="detail-intro">
          <span className="eyebrow">{recipe.category}</span>
          <h1>{recipe.name}</h1>
          <p>{recipe.description}</p>
          <div className="detail-meta">
            <span>
              <Icon name="clock" /> <small>Tempo total</small>
              <strong>{totalTime(recipe)} min</strong>
            </span>
            <span>
              <Icon name="users" /> <small>Rendimento</small>
              <strong>{servings} porções</strong>
            </span>
          </div>
          <div className="detail-actions">
            <button className={`primary-button ${favorite ? "saved" : ""}`} onClick={onFavorite}>
              <Icon name="heart" /> {favorite ? "Salva no caderno" : "Salvar receita"}
            </button>
            <button className="round-button" onClick={() => void share()} aria-label="Compartilhar">
              <Icon name="share" />
            </button>
            <button className="round-button" onClick={() => window.print()} aria-label="Imprimir">
              <Icon name="print" />
            </button>
            {onEdit && (
              <button className="pill-button" onClick={onEdit}>
                Editar receita
              </button>
            )}
          </div>
          {shareNote && (
            <p className="share-note" role="status">
              {shareNote}
            </p>
          )}
        </div>
      </section>
      <section className="recipe-body">
        <aside className="ingredients">
          <div className="recipe-title-row">
            <div>
              <span className="eyebrow">Separe tudo</span>
              <h2>Ingredientes</h2>
            </div>
            <div className="servings">
              <button
                aria-label="Diminuir porções"
                onClick={() => setServings((n) => Math.max(1, n - 1))}
              >
                −
              </button>
              <span>{servings}</span>
              <button aria-label="Aumentar porções" onClick={() => setServings((n) => n + 1)}>
                +
              </button>
            </div>
          </div>
          <ul>
            {(recipe.ingredients || []).map((item, index) => {
              const { qty, unit, name } = ingredientFields(item);
              const quantity = Number(qty)
                ? ((Number(qty) * servings) / baseServings).toLocaleString("pt-BR", {
                    maximumFractionDigits: 2,
                  })
                : "";
              return (
                <li key={index}>
                  <label className={checked.includes(index) ? "checked" : ""}>
                    <input
                      type="checkbox"
                      checked={checked.includes(index)}
                      onChange={() =>
                        setChecked((current) =>
                          current.includes(index)
                            ? current.filter((n) => n !== index)
                            : [...current, index],
                        )
                      }
                    />
                    <span>{[quantity, unit, name].filter(Boolean).join(" ")}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          {recipe.inspiration && (
            <div className="cook-tip">
              <strong>Inspiração original</strong>
              <p>
                {[recipe.inspiration.recipeName, recipe.inspiration.site]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {inspirationUrl && (
                <a className="text-button" href={inspirationUrl} target="_blank" rel="noreferrer">
                  Ver receita original
                </a>
              )}
            </div>
          )}
        </aside>
        <div className="preparation">
          <span className="eyebrow">Mãos à obra</span>
          <h2>Modo de preparo</h2>
          <ol>
            {(recipe.steps || []).map(stepFields).map((step, index) => (
              <li key={index} className={completed.includes(index) ? "completed" : ""}>
                <span className="step-number">0{index + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                  <label>
                    <input
                      type="checkbox"
                      checked={completed.includes(index)}
                      onChange={() =>
                        setCompleted((current) =>
                          current.includes(index)
                            ? current.filter((n) => n !== index)
                            : [...current, index],
                        )
                      }
                    />{" "}
                    Etapa concluída
                  </label>
                </div>
              </li>
            ))}
          </ol>
          {!!recipe.tips?.length && (
            <div className="cook-tip">
              <strong>Dica da cozinha</strong>
              {recipe.tips.map((tip, index) => (
                <p key={index}>{tip}</p>
              ))}
            </div>
          )}
          {recipe.media && (
            <div className="recipe-gallery">
              {recipe.media.gal1 && <Photo src={recipe.media.gal1} alt="Foto do preparo" />}
              {videoFile ? (
                <video src={videoFile} controls playsInline preload="none" />
              ) : (
                videoLink && (
                  <a className="text-button" href={videoLink} target="_blank" rel="noreferrer">
                    Assistir ao vídeo
                  </a>
                )
              )}
              {recipe.media.gal2 && <Photo src={recipe.media.gal2} alt="Foto da receita" />}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
