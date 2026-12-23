# Deploy (web + API)

O GitHub Pages **não** serve este app: ele é só estático, e aqui há um servidor
Next (`apps/web`) + uma API Node (`apps/api`, login/carreiras no Neon). O deploy
completo usa dois serviços:

| Parte | Onde | Raiz no repo |
| --- | --- | --- |
| Site (Next) | Vercel | `apps/web` |
| API (Hono) | Render | raiz (usa o `render.yaml`) |
| Banco | Neon (já configurado) | — |

O front chama `/api/...` na mesma origem e o Next faz rewrite para a API
(`API_URL` em `apps/web/next.config.ts`), então não há CORS nem cookie
cross-site. Em desenvolvimento local nada muda: sem `API_URL`, o destino é
`http://localhost:4000`.

## 1. API no Render

1. Render → New → Blueprint, aponte para este repo (ele lê o `render.yaml`),
   ou New → Web Service com:
   - Build Command: `npm install`
   - Start Command: `npm run start:api`
2. Variáveis de ambiente:
   - `DATABASE_URL` = connection string do Neon (a mesma do `.env` local)
   - `BETTER_AUTH_SECRET` = valor gerado (o blueprint gera um)
   - `WEB_URL` = deixe para o passo 3
3. Aguarde o deploy e teste `https://<seu-servico>.onrender.com/health`
   (deve responder `{"ok":true}`). O plano free dorme após inatividade —
   a primeira chamada demora ~1 min para acordar.

## 2. Web na Vercel

1. Vercel → New Project, importe este repo.
2. **Root Directory: `apps/web`**.
3. Variável de ambiente: `API_URL` = URL pública da API (sem barra final),
   ex.: `https://seja-tecnico-api.onrender.com`.
4. Deploy.

## 3. Fechar o ciclo

No Render, cadastre `WEB_URL` com o domínio final do site (sem barra final),
ex.: `https://seja-tecnico.vercel.app`, e faça redeploy/restart da API.
É essa origem que o Better Auth e o CORS aceitam.

## Opcional: login com Google

No console do Google Cloud, adicione como URI de redirecionamento autorizado:

```
https://<dominio-da-vercel>/api/auth/callback/google
```

E cadastre `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` no Render.

## Desenvolvimento local

Sem `API_URL`, continua igual:

```bash
npm run dev:api   # API em http://localhost:4000
npm run dev       # site em http://localhost:3000 (rewrite /api -> :4000)
```

## Testar online com um amigo (sem Render)

Cada um roda o próprio site local; o site do amigo usa a **sua** API por um
túnel público do Cloudflare. Mesma UI, mesmo servidor de jogo e mesmo banco
(o local da sua máquina, não o Neon).

Quem hospeda (precisa do `cloudflared`: `brew install cloudflared` no macOS,
`winget install --id Cloudflare.cloudflared` no Windows):

```bash
npm run dev:online
```

Ele sobe a API, o site e o túnel e mostra o comando para o amigo, algo como:

```bash
npm run dev:amigo -- https://xxxx.trycloudflare.com
```

Os dois abrem `http://localhost:3000`. A porta precisa ser a 3000, porque é a
origem que a API aceita para login. A URL muda a cada `dev:online`, e Ctrl+C
derruba tudo. Como o banco é o local de quem hospeda, cada um cria conta nele.
