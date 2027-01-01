// Sincronização usando um repositório PRIVADO do GitHub como "banco de dados".
// O app lê e grava um único arquivo JSON pela API de Contents. Cada gravação vira
// um commit — o histórico do repositório funciona como trilha de auditoria.

import { b64encodeUtf8, b64decodeUtf8 } from './util.js';

const API = 'https://api.github.com';

export class SyncError extends Error {
  constructor(message, { status, conflict = false } = {}) {
    super(message);
    this.status = status;
    this.conflict = conflict;
  }
}

export class GitHubStore {
  /** cfg: { owner, repo, branch, path, token } */
  constructor(cfg) {
    this.cfg = { branch: 'main', path: 'financas.json', ...cfg };
  }

  headers(extra = {}) {
    return {
      Authorization: `Bearer ${this.cfg.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...extra,
    };
  }

  url(p) {
    const { owner, repo } = this.cfg;
    return `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${p}`;
  }

  async request(path, opts = {}) {
    let res;
    try {
      res = await fetch(this.url(path), { cache: 'no-store', ...opts, headers: this.headers(opts.headers) });
    } catch {
      throw new SyncError('Sem conexão com o GitHub', { status: 0 });
    }
    // Tokens com validade informam o vencimento (só é legível se o GitHub expuser o cabeçalho via CORS)
    const exp = res.headers.get('github-authentication-token-expiration');
    if (exp) this.tokenExpiry = exp.slice(0, 10);
    if (res.ok) return res.status === 204 ? null : res.json();
    let msg = '';
    try { msg = (await res.json()).message || ''; } catch { /* ignore */ }
    const s = res.status;
    if (s === 401) throw new SyncError('Token inválido ou expirado (401)', { status: s });
    if (s === 403 && /rate limit/i.test(msg)) throw new SyncError('Limite de requisições do GitHub atingido; tente em alguns minutos', { status: s });
    if (s === 403) throw new SyncError('O token não tem permissão de escrita neste repositório (403)', { status: s });
    if (s === 404) throw new SyncError('Não encontrado (404)', { status: s });
    if (s === 409 || (s === 422 && /sha/i.test(msg))) throw new SyncError('Conflito de versão', { status: s, conflict: true });
    throw new SyncError(`Erro do GitHub ${s}: ${msg}`, { status: s });
  }

  /** Confere acesso e se o repositório é privado. */
  async checkRepo() {
    const r = await this.request('');
    return {
      private: !!r.private,
      canWrite: !!(r.permissions?.push || r.permissions?.admin || r.permissions?.maintain),
      defaultBranch: r.default_branch,
      fullName: r.full_name,
    };
  }

  /** Lê o arquivo. Retorna { data, sha } ou null se ainda não existir. */
  async read(path = this.cfg.path) {
    const { branch } = this.cfg;
    let file;
    try {
      file = await this.request(`/contents/${encodePath(path)}?ref=${encodeURIComponent(branch)}&t=${Date.now()}`);
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
    let text;
    if (file.content && file.encoding === 'base64') {
      text = b64decodeUtf8(file.content);
    } else {
      // Arquivos > 1 MB: a API de Contents não devolve o conteúdo; usa a API de blobs.
      const blob = await this.request(`/git/blobs/${file.sha}`);
      text = b64decodeUtf8(blob.content);
    }
    let data;
    try { data = JSON.parse(text); }
    catch { throw new SyncError('O arquivo de dados no GitHub não é um JSON válido'); }
    return { data, sha: file.sha };
  }

  /** Metadados de um arquivo qualquer do repositório (sha e tamanho) ou null. */
  async meta(path) {
    try {
      const f = await this.request(`/contents/${encodePath(path)}?ref=${encodeURIComponent(this.cfg.branch)}&t=${Date.now()}`);
      return { sha: f.sha, size: f.size };
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  /** Grava um arquivo binário (conteúdo já em base64). `sha` só para substituir um existente. */
  async putFile(path, b64, message, sha) {
    const body = { message, content: b64, branch: this.cfg.branch };
    if (sha) body.sha = sha;
    const r = await this.request(`/contents/${encodePath(path)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return r?.content?.sha;
  }

  async deleteFile(path, sha, message) {
    await this.request(`/contents/${encodePath(path)}`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, sha, branch: this.cfg.branch }),
    });
  }

  /** Baixa um arquivo como Blob (comprovantes). */
  async raw(path) {
    let res;
    try {
      res = await fetch(this.url(`/contents/${encodePath(path)}?ref=${encodeURIComponent(this.cfg.branch)}`), {
        cache: 'no-store', headers: this.headers({ Accept: 'application/vnd.github.raw+json' }),
      });
    } catch {
      throw new SyncError('Sem conexão com o GitHub', { status: 0 });
    }
    if (!res.ok) throw new SyncError(`Erro do GitHub ${res.status}`, { status: res.status });
    return res.blob();
  }

  /** Aciona um workflow do GitHub Actions (robô de cotações). Precisa da permissão Actions: write. */
  async dispatch(workflow) {
    await this.request(`/actions/workflows/${encodeURIComponent(workflow)}/dispatches`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ref: this.cfg.branch }),
    });
  }

  /** Grava o arquivo. `sha` é obrigatório quando o arquivo já existe. */
  async write(data, sha, message) {
    const { path, branch } = this.cfg;
    const body = {
      message: message || 'Atualização',
      content: b64encodeUtf8(serialize(data)),
      branch,
    };
    if (sha) body.sha = sha;
    const r = await this.request(`/contents/${encodePath(path)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return r?.content?.sha;
  }
}

function encodePath(p) {
  return String(p).split('/').map(encodeURIComponent).join('/');
}

/**
 * JSON com um registro por linha: compacto, mas com "diffs" legíveis no GitHub
 * (cada lançamento novo aparece como uma linha adicionada no commit).
 */
export function serialize(data) {
  const lines = ['{'];
  const keys = Object.keys(data);
  keys.forEach((k, i) => {
    const v = data[k];
    const comma = i < keys.length - 1 ? ',' : '';
    if (v && typeof v === 'object' && !Array.isArray(v) && k !== 'meta') {
      const ids = Object.keys(v);
      if (!ids.length) { lines.push(` ${JSON.stringify(k)}: {}${comma}`); return; }
      lines.push(` ${JSON.stringify(k)}: {`);
      ids.forEach((id, j) => {
        lines.push(`  ${JSON.stringify(id)}: ${JSON.stringify(v[id])}${j < ids.length - 1 ? ',' : ''}`);
      });
      lines.push(` }${comma}`);
    } else {
      lines.push(` ${JSON.stringify(k)}: ${JSON.stringify(v)}${comma}`);
    }
  });
  lines.push('}');
  return lines.join('\n') + '\n';
}

// ---------- Código de convite (para configurar o aparelho da outra pessoa) ----------
export function makeInvite(cfg) {
  const payload = { o: cfg.owner, r: cfg.repo, b: cfg.branch, p: cfg.path, t: cfg.token };
  return 'FF1.' + b64encodeUtf8(JSON.stringify(payload)).replace(/=+$/, '');
}

export function parseInvite(code) {
  const s = String(code || '').trim();
  if (!s.startsWith('FF1.')) throw new Error('Código de convite inválido');
  let b64 = s.slice(4).replace(/\s/g, '');
  while (b64.length % 4) b64 += '=';
  let j;
  try { j = JSON.parse(b64decodeUtf8(b64)); } catch { throw new Error('Código de convite inválido — copie o código inteiro de novo'); }
  if (!j.o || !j.r || !j.t) throw new Error('Código de convite incompleto');
  return { owner: j.o, repo: j.r, branch: j.b || 'main', path: j.p || 'financas.json', token: j.t };
}
