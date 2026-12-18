// Coleta as skills (repositórios com SKILL.md) criadas no GitHub, semana a semana
// (segunda a domingo), atualiza as estrelas de tudo o que já foi visto, guarda uma
// "foto" diária das estrelas e calcula o ganho desta semana contra a anterior.
//
// Uso:
//   node scripts/coletar.mjs                  # semana atual + anterior (rodar 1× por dia)
//   node scripts/coletar.mjs --semanas 4      # refaz as últimas 4 semanas
//   node scripts/coletar.mjs --min 20         # mínimo de estrelas (padrão 10)
//
// Requer o GitHub CLI (`gh`) logado.
// Nenhum token é lido ou impresso aqui.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";

const run = promisify(execFile);
const args = process.argv.slice(2);
const arg = (nome, padrao) => {
  const i = args.indexOf(nome);
  return i >= 0 ? args[i + 1] : padrao;
};
const N_SEMANAS = Number(arg("--semanas", 2));
const MIN_ESTRELAS = Number(arg("--min", 10));

const DATA = new URL("../data/", import.meta.url);
const arq = (p) => new URL(p, DATA);

const BUSCAS = [
  "topic:claude-skills",
  "topic:agent-skills",
  "topic:claude-code-skills",
  "topic:claude-skill",
  "topic:agent-skill",
  "topic:skills topic:claude-code",
  "topic:codex-skills",
  "claude skill in:name,description",
  "claude skills in:name,description",
  "agent skills in:name,description",
  "SKILL.md in:readme,description",
];

// ---------- utilidades ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dia = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const somaDias = (iso, n) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return dia(d);
};
const segundaDe = (iso) => {
  const d = new Date(iso + "T12:00:00");
  return somaDias(iso, -((d.getDay() + 6) % 7));
};
const hoje = dia(Date.now());

async function lerJSON(url, padrao) {
  try {
    return JSON.parse(await readFile(url, "utf8"));
  } catch {
    return padrao;
  }
}
const gravar = (url, obj) => writeFile(url, JSON.stringify(obj, null, 1));

async function gh(a) {
  const { stdout } = await run("gh", ["api", ...a], { maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(stdout);
}

async function emLotes(lista, tamanho, fn) {
  const saida = [];
  for (let i = 0; i < lista.length; i += tamanho) {
    saida.push(...(await Promise.all(lista.slice(i, i + tamanho).map(fn))));
  }
  return saida;
}

// ---------- GitHub ----------
async function buscar(q, inicio, fim, page) {
  for (let t = 0; t < 4; t++) {
    try {
      return await gh([
        "-X", "GET", "search/repositories",
        "-f", `q=${q} created:${inicio}..${fim} stars:>=${MIN_ESTRELAS}`,
        "-f", "sort=stars", "-f", "order=desc",
        "-f", "per_page=100", "-f", `page=${page}`,
      ]);
    } catch (e) {
      if (/rate limit|403|429/i.test(String(e.stderr || e.message))) {
        console.log("  limite de busca do GitHub, esperando 60 s...");
        await sleep(60_000);
      } else throw e;
    }
  }
  return { items: [] };
}

async function skillsDoRepo(r) {
  try {
    const t = await gh([`repos/${r.full_name}/git/trees/${encodeURIComponent(r.default_branch)}?recursive=1`]);
    const caminhos = (t.tree || [])
      .filter((n) => n.type === "blob" && /(^|\/)SKILL\.md$/i.test(n.path))
      .map((n) => n.path);
    const nomes = caminhos.map((p) => {
      const partes = p.split("/");
      return partes.length > 1 ? partes[partes.length - 2] : r.name;
    });
    return { total: caminhos.length, nomes: [...new Set(nomes)] };
  } catch {
    return { total: 0, nomes: [] };
  }
}

// Estrelas e forks atuais de muitos repositórios, 80 por consulta GraphQL.
async function estrelasAtuais(repos) {
  const mapa = {};
  for (let i = 0; i < repos.length; i += 80) {
    const lote = repos.slice(i, i + 80);
    const campos = lote
      .map((full, j) => {
        const [o, n] = full.split("/");
        return `r${j}: repository(owner: ${JSON.stringify(o)}, name: ${JSON.stringify(n)}) { stargazerCount forkCount }`;
      })
      .join("\n");
    try {
      const { stdout } = await run("gh", ["api", "graphql", "-f", `query=query { ${campos} }`], {
        maxBuffer: 16 * 1024 * 1024,
      }).catch((e) => ({ stdout: e.stdout || "{}" })); // repositório apagado gera erro parcial
      const d = JSON.parse(stdout).data || {};
      lote.forEach((full, j) => {
        if (d[`r${j}`]) mapa[full] = { estrelas: d[`r${j}`].stargazerCount, forks: d[`r${j}`].forkCount };
      });
    } catch {
      /* mantém os valores antigos deste lote */
    }
  }
  return mapa;
}

// ---------- coleta de uma semana ----------
async function coletarSemana(inicio) {
  const fimSemana = somaDias(inicio, 6);
  const fim = fimSemana < hoje ? fimSemana : hoje;
  const anterior = await lerJSON(arq(`semanas/${inicio}.json`), { skills: [] });
  const conhecidos = new Map(anterior.skills.map((s) => [s.repo, s]));

  console.log(`\nSemana ${inicio} a ${fimSemana}${fim < fimSemana ? " (em andamento)" : ""}`);
  const candidatos = new Map();
  for (const q of BUSCAS) {
    for (let page = 1; page <= 2; page++) {
      const r = await buscar(q, inicio, fim, page);
      for (const it of r.items || []) if (!it.fork && !it.archived) candidatos.set(it.full_name, it);
      if (!r.items || r.items.length < 100) break;
      await sleep(2200);
    }
    await sleep(2200);
  }

  const novos = [...candidatos.values()].filter((r) => !conhecidos.has(r.full_name));
  console.log(`  ${candidatos.size} candidatos, ${novos.length} novos para conferir SKILL.md`);
  const verificados = new Map(
    (await emLotes(novos, 10, async (r) => [r.full_name, await skillsDoRepo(r)])).filter(([, s]) => s.total > 0)
  );

  const skills = [];
  for (const r of candidatos.values()) {
    const velho = conhecidos.get(r.full_name);
    const s = verificados.get(r.full_name) || (velho && { total: velho.qtd_skills, nomes: velho.skills });
    if (!s) continue;
    skills.push({
      repo: r.full_name,
      nome: r.name,
      dono: r.owner.login,
      avatar: r.owner.avatar_url,
      url: r.html_url,
      descricao: r.description || "",
      estrelas: r.stargazers_count,
      forks: r.forks_count,
      linguagem: r.language,
      topicos: r.topics || [],
      criado_em: r.created_at,
      qtd_skills: s.total,
      skills: s.nomes.slice(0, 12),
    });
  }
  // Repositórios que já estavam na semana e sumiram da busca continuam (ex.: mudaram a descrição).
  for (const velho of anterior.skills) if (!candidatos.has(velho.repo)) skills.push(velho);

  return { semana: inicio, inicio, fim: fimSemana, em_andamento: fim < fimSemana, candidatos: candidatos.size, skills };
}

// ---------- histórico de estrelas ----------
async function carregarFotos() {
  await mkdir(arq("historico/"), { recursive: true });
  const nomes = (await readdir(arq("historico/"))).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
  const fotos = [];
  for (const n of nomes) fotos.push({ data: n.slice(0, 10), estrelas: await lerJSON(arq(`historico/${n}`), {}) });
  return fotos;
}

// Estrelas do repositório na data: 0 se ainda não existia; senão a foto mais recente até a data.
function estrelasEm(s, data, fotos) {
  if (dia(s.criado_em) > data) return 0;
  for (let i = fotos.length - 1; i >= 0; i--) {
    if (fotos[i].data <= data && s.repo in fotos[i].estrelas) return fotos[i].estrelas[s.repo];
  }
  return null;
}

// ---------- principal ----------
async function main() {
  await mkdir(arq("semanas/"), { recursive: true });
  const atual = segundaDe(hoje);
  const semanasAlvo = Array.from({ length: N_SEMANAS }, (_, i) => somaDias(atual, -7 * i)).reverse();
  console.log(`Coletando ${N_SEMANAS} semana(s), mínimo de ${MIN_ESTRELAS} estrelas.`);

  for (const inicio of semanasAlvo) {
    const s = await coletarSemana(inicio);
    await gravar(arq(`semanas/${inicio}.json`), s);
    console.log(`  ${s.skills.length} repositórios de skills.`);
  }

  // Todas as semanas já coletadas (inclusive as antigas, que não foram refeitas agora).
  const ids = (await readdir(arq("semanas/"))).filter((n) => n.endsWith(".json")).map((n) => n.slice(0, 10)).sort();
  const semanas = {};
  for (const id of ids) semanas[id] = await lerJSON(arq(`semanas/${id}.json`), { skills: [] });

  // Estrelas de hoje para tudo o que já foi visto.
  const todos = [...new Set(Object.values(semanas).flatMap((s) => s.skills.map((x) => x.repo)))];
  console.log(`\nAtualizando estrelas de ${todos.length} repositórios...`);
  const agora = await estrelasAtuais(todos);
  const foto = {};
  for (const s of Object.values(semanas))
    for (const x of s.skills) {
      if (agora[x.repo]) Object.assign(x, agora[x.repo]);
      foto[x.repo] = x.estrelas;
    }
  await mkdir(arq("historico/"), { recursive: true });
  await gravar(arq(`historico/${hoje}.json`), foto);
  const fotos = await carregarFotos();

  // Ganho de estrelas: hoje × ontem (24 h) e últimos 7 dias × os 7 anteriores.
  const [d1, d2, d7, d14] = [-1, -2, -7, -14].map((n) => somaDias(hoje, n));
  const dif = (a, b) => (a === null || b === null ? null : a - b);
  const agoraMs = Date.now();
  const indice = [];
  for (const id of ids) {
    const s = semanas[id];
    for (const x of s.skills) {
      const [e1, e2, e7, e14] = [d1, d2, d7, d14].map((d) => estrelasEm(x, d, fotos));
      x.ganho_hoje = dif(x.estrelas, e1);
      x.ganho_ontem = dif(e1, e2);
      x.ganho_semana = dif(x.estrelas, e7);
      x.ganho_semana_anterior = dif(e7, e14);
      x.estrelas_por_dia = Math.round((x.estrelas / Math.max((agoraMs - new Date(x.criado_em)) / 864e5, 0.5)) * 10) / 10;
      delete x.descricao_pt;
    }
    s.skills = s.skills.filter((x) => x.estrelas >= MIN_ESTRELAS).sort((a, b) => b.estrelas - a.estrelas);
    s.gerado_em = new Date().toISOString();
    s.min_estrelas = MIN_ESTRELAS;
    s.total = s.skills.length;
    await gravar(arq(`semanas/${id}.json`), s);
    indice.push({ id, inicio: s.inicio, fim: s.fim, em_andamento: s.fim > hoje, total: s.total });
  }
  await gravar(arq("semanas.json"), {
    gerado_em: new Date().toISOString(),
    fotos: fotos.length,
    primeira_foto: fotos[0]?.data,
    semanas: indice.reverse(),
  });

  const ultima = semanas[atual];
  console.log(`\nPronto. Semana atual: ${ultima.total} repositórios. Fotos de estrelas guardadas: ${fotos.length}.`);
  for (const [i, s] of ultima.skills.slice(0, 10).entries())
    console.log(`${String(i + 1).padStart(2)}. ${s.repo} — ${s.estrelas}★ (+${s.ganho_semana ?? "?"} na semana)`);
}

main().catch((e) => {
  console.error("Falhou:", e.message);
  process.exit(1);
});
