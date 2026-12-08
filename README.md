# The Recipe Book

Um único aplicativo React + Vite + TypeScript com API em **Cloudflare Workers** e o **D1 original**. A versão publicada no Cloudflare não depende de Figma Make, Pages nem de serviços de banco externos.

## Publicar do GitHub, sem instalar ferramentas

1. Envie este repositório ao GitHub. No painel Cloudflare, no **mesmo account que possui o D1 `the-recipe-book-db`**, abra **Workers & Pages → Create → Workers → Connect GitHub** (ou conecte o Git em **Settings → Builds** de um Worker já existente). Selecione este repositório, a branch de produção e o diretório raiz. Configure o Worker com o nome `the-recipe-book`.
2. Em **Builds**, use `npm run typecheck && npm run build && npm test` como comando de build e `npx wrangler deploy` como comando de deploy, com Node **22**. O repositório ainda não tem arquivo de lock (`pnpm-lock.yaml` ou `package-lock.json`); o Cloudflare instala as dependências a partir do `package.json`. Não habilite deploys de outras branches que apontem para o mesmo D1 de produção.
3. Em **Settings → Variables and Secrets** do **Worker**, cadastre `ADMIN_PASSWORD` e `AUTH_SECRET` como **Secret**, não como variáveis públicas ou de build. Use os valores do projeto original, se deseja manter a senha e a assinatura da sessão. Um novo `AUTH_SECRET` deve ser aleatório e ter pelo menos 32 caracteres; trocá-lo invalida sessões antigas. Não coloque os segredos no GitHub ou no frontend.
4. Confira em **Settings → Bindings** que `DB` aponta para `the-recipe-book-db`. O ID vem do `wrangler.toml` original e já está em `wrangler.jsonc`. **Não crie outro banco e não execute migrações remotas** se as tabelas originais já existem. Antes do corte, confirme no console D1 que `recipes` e `site_settings` existem e que o catálogo da nova versão corresponde ao atual. Só então aponte o domínio público para o Worker em **Settings → Domains & Routes**. Preservar o mesmo domínio também preserva os favoritos locais dos visitantes.
5. Abra `/admin` por HTTPS e confirme o login existente. No domínio de produção, confirme a consulta do catálogo e as permissões. Se o banco falhar, confira as tabelas e o binding; não substitua dados por exemplos nem publique sobre o site atual até concluir a conferência.

O deploy é feito pelo **Workers Builds** do Cloudflare. Não há migrações de dados no deploy.

## Dados e permissões

- `DB` usa as tabelas `recipes` e `site_settings`, com os campos e a chave `covers` originais. Os três pratos que já estavam no código original são mesclados com as linhas do D1 pelo ID original: edições e marcações de exclusão existentes têm precedência. Receitas demonstrativas do frontend não são inseridas nem usadas como fallback do D1. Nenhuma linha remota é alterada automaticamente.
- Contrato da API original: `GET /api/recipes`, `POST /api/recipes` (cadastro e edição), `DELETE /api/recipes/:id`, `GET|PUT /api/settings`, `GET /api/session`, `POST /api/login` e `POST /api/logout`. Escritas exigem o cookie `recipe_admin` assinado e validado no Worker.
- O menu do site tem **Entrar** (abre `/admin`). Com a sessão ativa, o menu mostra **+ Nova receita** e **Minhas receitas**, e cada receita ganha **Editar receita**. Esses atalhos só aparecem para quem está conectada; as permissões continuam sendo verificadas no Worker.
- No formulário é possível criar uma **nova categoria** direto no campo Categoria. Ela passa a aparecer no site quando a primeira receita com ela é salva. O rascunho de uma receita nova fica guardado no aparelho até ser salvo ou descartado.
- Em **Fotos e categorias** (administração): foto principal do início, receita do cartão “Do caderno” (campo `featured` da chave `covers`; vazio = a mais recente), fotos das categorias e **+ Adicionar nova categoria**. Categorias criadas ali ficam como chaves de `covers.cats` e aparecem no site mesmo sem receitas; só elas podem ser removidas, e apenas enquanto não têm receitas.
- Novas fotos são convertidas para JPEG no navegador. Fotos da receita, da galeria e da página inicial: lado maior de até 1200 px e até 150 KB. Capas das categorias: até 640 px e 40 KB, porque todas ficam juntas em uma linha de `site_settings`. KB = 1024 bytes; o Worker confere os mesmos limites. Fotos já armazenadas não são regravadas automaticamente. Ao adicionar uma foto, o navegador precisa conseguir decodificar o formato enviado. Exporte como JPEG ou PNG se o dispositivo não abrir HEIC.
- Links de inspiração, dicas, imagens e links de vídeo existentes continuam legíveis. O upload direto de arquivos de vídeo que dependia de um serviço do ambiente original não está disponível; use o campo de link. Nenhum serviço novo de armazenamento foi criado.

## PWA

- **Android (Chrome, Edge, Samsung Internet):** abra o endereço HTTPS e toque em **Instalar app** no menu do site (ou use **Instalar app / Adicionar à tela inicial** no menu do navegador).
- **iOS (Safari):** o botão **Instalar app** do site mostra o passo a passo: **Compartilhar → Adicionar à Tela de Início**.
- O botão some quando o site já está aberto como app instalado. Pressionar o ícone do app no Android mostra atalhos para Receitas, Categorias e Favoritos.
- Sem internet, o service worker pode mostrar uma página estática em rotas públicas. O catálogo, a sessão e a administração não funcionam offline. Nenhuma resposta de API, tela administrativa ou receita dinâmica é armazenada pelo service worker.

## Desenvolvimento e verificações

Somente para desenvolvimento/CI; a administradora faz a configuração pelo painel Cloudflare.

```sh
npm install
npm run db:local
npm run dev
```

Para testar a sessão localmente, defina `ADMIN_PASSWORD` e `AUTH_SECRET` em `.dev.vars` ignorado pelo Git, com **valores locais diferentes dos de produção**. Use `localhost`; o cookie mantém os mesmos atributos `Secure`, `HttpOnly` e `SameSite=Strict`. O D1 local é isolado; não é cópia do banco remoto.

```sh
npm run typecheck
npm run build
npm test
```

O plugin oficial gera o Worker em `dist/the_recipe_book/`, o frontend em `dist/client/` e o redirecionamento de configuração do Wrangler em `.wrangler/deploy/config.json`. `npm run deploy` é a alternativa manual para mantenedores com acesso ao Cloudflare; não é necessário no fluxo pelo GitHub.
