// Servidor estático mínimo para ver o site localmente: node scripts/servir.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const porta = Number(process.env.PORT || 4321);
const tipos = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };

createServer(async (req, res) => {
  const caminho = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  const arquivo = join(raiz, caminho.endsWith("/") ? caminho + "index.html" : caminho);
  if (!arquivo.startsWith(raiz)) return res.writeHead(403).end();
  try {
    const corpo = await readFile(arquivo);
    res.writeHead(200, { "content-type": tipos[extname(arquivo)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(corpo);
  } catch {
    res.writeHead(404).end("não encontrado");
  }
}).listen(porta, "127.0.0.1", () => console.log(`Top Skills em http://localhost:${porta}`));
