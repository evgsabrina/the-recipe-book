// Cloudflare Pages: envia todas as rotas /api/* para a mesma API do Worker (worker/index.ts).
// O restante do site é servido pelo Pages a partir de dist/client.
import worker from "../../worker/index";

type PagesContext = {
  request: Request;
  env: Parameters<typeof worker.fetch>[1];
};

export const onRequest = (context: PagesContext) => worker.fetch(context.request, context.env);
