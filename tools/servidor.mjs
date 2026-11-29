import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const raiz = join(import.meta.dirname, '..', 'site');
const porta = Number(process.env.PORT ?? 5500);
const tipos = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

createServer(async (req, res) => {
  const caminho = new URL(req.url, 'http://localhost').pathname;
  // Como o GitHub Pages: pasta sem barra redireciona; pasta com barra serve o index.html.
  const relativo = normalize(caminho.endsWith('/') ? `${caminho}index.html` : caminho).replace(/^[/\\]+/, '');
  if (relativo.startsWith('..')) {
    res.writeHead(403).end();
    return;
  }
  try {
    if ((await stat(join(raiz, relativo))).isDirectory()) {
      res.writeHead(301, { Location: `${caminho}/` }).end();
      return;
    }
  } catch {
    // não existe: cai no 404 abaixo
  }
  try {
    const corpo = await readFile(join(raiz, relativo));
    res.writeHead(200, { 'Content-Type': tipos[extname(relativo)] ?? 'application/octet-stream' });
    res.end(corpo);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Não encontrado');
  }
}).listen(porta, () => console.log(`Servindo site/ em http://localhost:${porta}`));
