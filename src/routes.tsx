import { createBrowserRouter } from "react-router";
import App from "./App";

export const router = createBrowserRouter([
  { path: "/", element: <App view="home" /> },
  { path: "/receitas", element: <App view="recipes" /> },
  { path: "/receitas/:id", element: <App view="detail" /> },
  { path: "/categorias", element: <App view="categories" /> },
  { path: "/favoritos", element: <App view="favorites" /> },
  { path: "/admin", lazy: async () => ({ Component: (await import("./admin/Admin")).Admin }) },
  { path: "*", element: <App view="missing" /> },
]);
