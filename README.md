# Top Skills da Semana

Ranking semanal das skills de IA (repositórios com `SKILL.md`) criadas no GitHub, com quantas estrelas cada uma ganhou hoje e na semana.

## O que a página mostra

- **Semanas** de segunda a domingo, com um seletor para ver as anteriores.
- **Mínimo de 100 estrelas** no ranking, com filtro para 250+ e 500+. A coleta guarda a partir de 10 estrelas, para já ter o histórico de quem passa de 100 depois.
- **Ordens:** mais estrelas, subindo rápido (estrelas ÷ dias de vida), em alta hoje, ganho na semana, mais novas e mais skills.
- **Ganho de estrelas:** hoje contra ontem, e esta semana contra a anterior.

## Como os dados são feitos

1. 11 buscas no GitHub (tópicos como `claude-skills` e `agent-skills`, e textos como "claude skill" e "SKILL.md"), por repositórios criados na semana e com pelo menos 10 estrelas.
2. Cada candidato é conferido: só entra se tiver ao menos 1 arquivo `SKILL.md`.
3. Todo dia as estrelas de todos os repositórios já vistos são atualizadas e guardadas em `data/historico/AAAA-MM-DD.json`. O ganho de hoje e da semana é a diferença entre essas fotos.

A coleta roda sozinha todo dia às 06:00 de Brasília pelo GitHub Actions (`.github/workflows/coleta-diaria.yml`), que também publica o site no GitHub Pages.

## Rodar localmente

Precisa do GitHub CLI (`gh`) logado.

```bash
node scripts/coletar.mjs               # semana atual + anterior
node scripts/coletar.mjs --semanas 4   # refaz as últimas 4 semanas
node scripts/coletar.mjs --min 20      # outro mínimo de estrelas
node scripts/servir.mjs                # abre em http://localhost:4321
```
