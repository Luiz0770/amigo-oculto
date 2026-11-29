# 🎁 Amigo Oculto da Família

Sorteador de amigo oculto com um único link: cada pessoa se cadastra com nome, telefone e senha; o organizador define no painel quem pode tirar quem e libera o sorteio. Ninguém tira a si mesmo, ninguém é tirado duas vezes e cada um vê só o próprio resultado.

- **Site:** HTML/CSS/JS puro em [`site/`](site), publicado no GitHub Pages a cada push na `main`.
- **Backend:** Supabase (Auth, Postgres com RLS, Realtime e Edge Functions) — [`supabase/`](supabase).
- **Testes:** `npm test` (unitários) e `node tests/integracao.mjs cadastro|sorteio` (integração contra o projeto real).
- **Desenho e plano:** [`docs/superpowers/`](docs/superpowers).

A chave em `site/config.js` é a chave **publicável** do Supabase (pública por natureza); a segurança vem das políticas RLS e das Edge Functions.
