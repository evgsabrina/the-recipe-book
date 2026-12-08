import originalRecipes from "./original-recipes.json";

export const categories = [
  "Massas",
  "Carnes",
  "Frango",
  "Peixes e frutos do mar",
  "Saladas",
  "Acompanhamentos",
  "Sobremesas",
  "Bolos e Recheios",
  "Pães",
  "Bebidas",
  "Sopas e Caldos",
] as const;

export const difficulties = ["Fácil", "Média", "Difícil"] as const;

export const defaultHero = "/hero-pasta.jpg";
// Fotos de receitas e da página inicial: maiores, para ficarem nítidas em telas boas.
export const maxImageSide = 1200;
export const maxImageBytes = 150 * 1024;
// Capas das categorias (círculos pequenos): ficam leves porque todas são salvas juntas.
export const coverImageSide = 640;
export const coverImageBytes = 40 * 1024;
export type ImageLimits = { side: number; bytes: number };
export const photoLimits: ImageLimits = { side: maxImageSide, bytes: maxImageBytes };
export const coverLimits: ImageLimits = { side: coverImageSide, bytes: coverImageBytes };

export type Ingredient = { qty: number; unit: string; name: string };
export type Step = { title: string; text: string };
// featured: id da receita do cartão "Do caderno" na página inicial (vazio = a mais recente).
export type Covers = { hero?: string; cats?: Record<string, string>; featured?: string };
export type Recipe = {
  id: string;
  name: string;
  description: string;
  category: string;
  image?: string;
  prepTime: number;
  cookTime: number;
  yield: number;
  difficulty: string;
  createdAt: string;
  ingredients: (Ingredient | [number, string, string])[];
  steps: (Step | [string, string])[];
  tips?: string[];
  inspiration?: { site?: string; recipeName?: string; url?: string };
  media?: { gal1?: string; video?: string; gal2?: string; videoUrl?: string };
  custom?: boolean;
};
export type StoredRecipe = Recipe | { id: string; __deleted: true };

const builtins = originalRecipes as Recipe[];
export const builtinIds = new Set(builtins.map(({ id }) => id));

export function catalogFromDB(stored: StoredRecipe[]) {
  const byId = new Map<string, StoredRecipe>(builtins.map((recipe) => [recipe.id, recipe]));
  for (const record of stored) byId.set(record.id, record);
  return [...byId.values()]
    .filter((record): record is Recipe => !("__deleted" in record))
    .map((recipe) =>
      recipe.category === "Bolos e tortas" ? { ...recipe, category: "Bolos e Recheios" } : recipe,
    )
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
}

export function ingredientFields(item: Recipe["ingredients"][number]): Ingredient {
  return Array.isArray(item) ? { qty: item[0], unit: item[1], name: item[2] } : item;
}

export function stepFields(item: Recipe["steps"][number]): Step {
  return Array.isArray(item) ? { title: item[0], text: item[1] } : item;
}

export const totalTime = (recipe: Recipe) =>
  (Number(recipe.prepTime) || 0) + (Number(recipe.cookTime) || 0);

export function webUrl(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol)) return url.href;
  } catch {}
  return undefined;
}
