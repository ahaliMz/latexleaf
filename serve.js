// Latexleaf Full-Stack Server: Static UI, Auth, Multi-Project Persistence, Real-Time SSE Sync, AI & TeX Compile
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  registerUser,
  loginUser,
  getUserByToken,
  logoutToken,
  updateUserProfile,
  changeUserPassword,
  generateRecoveryKey,
  recoverPasswordWithKey,
  listUserSessions,
  revokeUserSession,
  revokeOtherUserSessions,
  deleteUserAccount,
  lookupRegisteredUsers,
  claimGuestProject,
  listProjects,
  getProject,
  saveProject,
  createProject,
  deleteProject,
  resolveProjectAccess
} from './server/store.js';
import { detectEngine, runTexCompile } from './server/tex_runner.js';
import { runAiCompose } from './server/ai_service.js';
import { fetchCitationByQuery } from './server/academic_service.js';

const PORT = process.env.PORT || 3000;
const ROOT_DIR = process.cwd();
const defaultTexPath = detectEngine('pdflatex');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

// Real-Time SSE Room Registry: projectId -> Set<{ clientId, user, file, line, res }>
const sseRooms = new Map();

function getPresenceList(projectId) {
  const room = sseRooms.get(projectId);
  if (!room) return [];
  const seen = new Map();
  for (const client of room) {
    seen.set(client.clientId, {
      clientId: client.clientId,
      name: client.name || 'Collaborator',
      email: client.email || '',
      file: client.file || 'main.tex',
      line: client.line || 1
    });
  }
  return Array.from(seen.values());
}

function broadcastToProject(projectId, eventName, payload, excludeClientId = null) {
  const room = sseRooms.get(projectId);
  if (!room) return;
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of room) {
    if (excludeClientId && client.clientId === excludeClientId) continue;
    try {
      client.res.write(frame);
    } catch {}
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req, limitBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > limitBytes) {
        req.destroy();
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  }
  return out;
}

function getAuthToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  const cookies = parseCookies(req);
  return cookies.latexleaf_session || null;
}

function setSessionCookie(res, token) {
  if (!token) return;
  res.setHeader('Set-Cookie', `latexleaf_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'latexleaf_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Share-Token');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const pathname = parsedUrl.pathname;

  // --- API ROUTES ---
  if (pathname.startsWith('/api/')) {
    try {
      // Health
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          status: 'ok',
          hasTexLive: !!defaultTexPath,
          texPath: defaultTexPath,
          platform: process.platform,
          aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY)
        });
      }

      // Auth
      if (req.method === 'POST' && pathname === '/api/auth/register') {
        const body = await readJsonBody(req);
        const result = registerUser(body, { userAgent: req.headers['user-agent'] });
        if (result.success && result.token) setSessionCookie(res, result.token);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req);
        const result = loginUser(body, { userAgent: req.headers['user-agent'] });
        if (result.success && result.token) setSessionCookie(res, result.token);
        return sendJson(res, result.success ? 200 : 401, result);
      }

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        const tok = getAuthToken(req);
        const user = getUserByToken(tok);
        return sendJson(res, 200, user ? { user, token: tok } : { user: null });
      }

      if (req.method === 'POST' && pathname === '/api/auth/logout') {
        logoutToken(getAuthToken(req));
        clearSessionCookie(res);
        return sendJson(res, 200, { success: true });
      }

      if (req.method === 'PUT' && pathname === '/api/auth/profile') {
        const body = await readJsonBody(req);
        const result = updateUserProfile(getAuthToken(req), body);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      if (req.method === 'PUT' && pathname === '/api/auth/password') {
        const body = await readJsonBody(req);
        const result = changeUserPassword(getAuthToken(req), body);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      if (req.method === 'POST' && pathname === '/api/auth/recovery-key') {
        const result = generateRecoveryKey(getAuthToken(req));
        return sendJson(res, result.success ? 200 : 401, result);
      }

      if (req.method === 'POST' && pathname === '/api/auth/recover') {
        const body = await readJsonBody(req);
        const result = recoverPasswordWithKey(body, { userAgent: req.headers['user-agent'] });
        if (result.success && result.token) setSessionCookie(res, result.token);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      if (req.method === 'GET' && pathname === '/api/auth/sessions') {
        const result = listUserSessions(getAuthToken(req));
        return sendJson(res, result.success ? 200 : 401, result);
      }

      if (req.method === 'POST' && pathname === '/api/auth/sessions/revoke-others') {
        const result = revokeOtherUserSessions(getAuthToken(req));
        return sendJson(res, result.success ? 200 : 401, result);
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/auth/sessions/')) {
        const sid = decodeURIComponent(pathname.slice('/api/auth/sessions/'.length));
        const result = revokeUserSession(getAuthToken(req), sid);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      if (req.method === 'DELETE' && pathname === '/api/auth/account') {
        const body = await readJsonBody(req);
        const result = deleteUserAccount(getAuthToken(req), body.password || '');
        if (result.success) clearSessionCookie(res);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      if (req.method === 'GET' && pathname === '/api/users/lookup') {
        const q = parsedUrl.searchParams.get('q') || '';
        const matches = lookupRegisteredUsers(getAuthToken(req), q);
        return sendJson(res, 200, { users: matches });
      }

      if (req.method === 'POST' && pathname === '/api/auth/claim-project') {
        const body = await readJsonBody(req);
        const result = claimGuestProject(getAuthToken(req), body.projectId);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      // Academic DOI / arXiv / CrossRef Search
      if (req.method === 'GET' && pathname === '/api/academic/search') {
        const q = parsedUrl.searchParams.get('q') || '';
        const result = await fetchCitationByQuery(q);
        return sendJson(res, result.success ? 200 : 400, result);
      }

      // Real-Time SSE Collaboration Stream (requires valid project access)
      if (req.method === 'GET' && pathname === '/api/events') {
        const projectId = parsedUrl.searchParams.get('projectId');
        const clientId = parsedUrl.searchParams.get('clientId') || crypto.randomBytes(6).toString('hex');
        const shareToken = parsedUrl.searchParams.get('token') || '';
        const authTok = parsedUrl.searchParams.get('authToken') || getAuthToken(req);
        const reqUser = getUserByToken(authTok);
        const name = reqUser?.name || parsedUrl.searchParams.get('name') || 'Guest Author';
        const email = reqUser?.email || parsedUrl.searchParams.get('email') || '';

        if (!projectId) return sendJson(res, 400, { error: 'projectId required' });
        const project = getProject(projectId);
        if (!project) return sendJson(res, 404, { error: 'Project not found' });
        const accessRole = resolveProjectAccess(project, reqUser, shareToken);
        if (!accessRole) return sendJson(res, 403, { error: 'Access denied to collaboration stream' });

        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
          'Access-Control-Allow-Origin': '*'
        });

        if (!sseRooms.has(projectId)) sseRooms.set(projectId, new Set());
        const room = sseRooms.get(projectId);
        const client = { clientId, name, email, file: 'main.tex', line: 1, res };
        room.add(client);

        broadcastToProject(projectId, 'presence', { members: getPresenceList(projectId) });

        const heartbeat = setInterval(() => {
          try { res.write(': ping\n\n'); } catch {}
        }, 20000);

        req.on('close', () => {
          clearInterval(heartbeat);
          room.delete(client);
          if (room.size === 0) {
            sseRooms.delete(projectId);
          } else {
            broadcastToProject(projectId, 'presence', { members: getPresenceList(projectId) });
          }
        });
        return;
      }

      // Update Live Presence Cursor (only active room members)
      if (req.method === 'POST' && pathname === '/api/presence') {
        const body = await readJsonBody(req);
        const room = sseRooms.get(body.projectId);
        if (room) {
          let updated = false;
          for (const c of room) {
            if (c.clientId === body.clientId) {
              c.file = body.file || c.file;
              c.line = body.line || c.line;
              if (body.name) c.name = body.name;
              updated = true;
            }
          }
          if (updated) {
            broadcastToProject(body.projectId, 'presence', { members: getPresenceList(body.projectId) });
          }
        }
        return sendJson(res, 200, { ok: true });
      }

      // Projects List & Create (user-scoped)
      if (req.method === 'GET' && pathname === '/api/projects') {
        const user = getUserByToken(getAuthToken(req));
        return sendJson(res, 200, { projects: listProjects(user) });
      }

      if (req.method === 'POST' && pathname === '/api/projects') {
        const user = getUserByToken(getAuthToken(req));
        if (!user) {
          return sendJson(res, 401, { error: 'Please sign in to save projects on the server.' });
        }
        const body = await readJsonBody(req);
        const project = createProject(body, user);
        return sendJson(res, 201, { project, accessRole: 'owner' });
      }

      // Project Item Routes: /api/projects/:id...
      const projMatch = pathname.match(/^\/api\/projects\/([a-zA-Z0-9_-]+)(?:\/(.*))?$/);
      if (projMatch) {
        const projectId = projMatch[1];
        const subRoute = projMatch[2] || '';
        const reqUser = getUserByToken(getAuthToken(req));
        const shareToken = parsedUrl.searchParams.get('token') || req.headers['x-share-token'] || '';

        if (req.method === 'GET' && !subRoute) {
          const project = getProject(projectId);
          if (!project) return sendJson(res, 404, { error: 'Project not found' });
          const accessRole = resolveProjectAccess(project, reqUser, shareToken);
          if (!accessRole) return sendJson(res, 403, { error: 'Access denied. Sign in or use a valid share link.' });
          return sendJson(res, 200, { project, accessRole, presence: getPresenceList(projectId) });
        }

        if (req.method === 'PUT' && !subRoute) {
          const existing = getProject(projectId);
          if (!existing) return sendJson(res, 404, { error: 'Project not found' });
          const accessRole = resolveProjectAccess(existing, reqUser, shareToken);
          if (!accessRole || accessRole === 'view') {
            return sendJson(res, 403, { error: 'Read-only access: saving modifications is disabled.' });
          }

          const body = await readJsonBody(req);
          const clientId = body._clientId || null;
          delete body._clientId;
          // Prevent collaborators from escalating privileges or altering ownership/tokens
          if (accessRole !== 'owner') {
            delete body.shareAccess;
            delete body.shareToken;
            delete body.collaborators;
            delete body.ownerId;
            delete body.ownerName;
            delete body.ownerEmail;
          }
          const saved = saveProject({ ...body, id: projectId });
          broadcastToProject(projectId, 'project_updated', {
            projectId,
            clientId,
            updatedAt: saved.updatedAt,
            files: saved.files,
            name: saved.name,
            engine: saved.engine,
            mainFile: saved.mainFile,
            shareAccess: saved.shareAccess,
            comments: saved.comments,
            history: saved.history,
            collaborators: saved.collaborators
          }, clientId);
          return sendJson(res, 200, { project: saved, accessRole });
        }

        if (req.method === 'DELETE' && !subRoute) {
          const existing = getProject(projectId);
          if (!existing) return sendJson(res, 404, { error: 'Project not found' });
          const accessRole = resolveProjectAccess(existing, reqUser, shareToken);
          if (accessRole !== 'owner' && existing.ownerId) {
            return sendJson(res, 403, { error: 'Only the project owner can delete this project.' });
          }
          if (!accessRole) return sendJson(res, 403, { error: 'Access denied.' });
          const deleted = deleteProject(projectId);
          const room = sseRooms.get(projectId);
          if (room) {
            for (const c of room) {
              try { c.res.end(); } catch {}
            }
            sseRooms.delete(projectId);
          }
          return sendJson(res, deleted ? 200 : 404, { success: deleted });
        }

        if (req.method === 'POST' && subRoute === 'collaborators') {
          const body = await readJsonBody(req);
          const project = getProject(projectId);
          if (!project) return sendJson(res, 404, { error: 'Project not found' });
          const accessRole = resolveProjectAccess(project, reqUser, shareToken);
          if (accessRole !== 'owner' && accessRole !== 'edit') {
            return sendJson(res, 403, { error: 'Permission denied to manage collaborators.' });
          }

          const email = String(body.email || '').trim().toLowerCase();
          if (!email || !email.includes('@')) return sendJson(res, 400, { error: 'Valid email is required' });

          const role = body.role === 'view' ? 'view' : 'edit';
          const collaborators = Array.isArray(project.collaborators) ? project.collaborators : [];
          const existing = collaborators.find(c => c.email === email);
          if (existing) {
            existing.role = role;
          } else {
            collaborators.push({
              id: 'col_' + crypto.randomBytes(4).toString('hex'),
              email,
              name: body.name || email.split('@')[0],
              role,
              addedAt: Date.now()
            });
          }
          const saved = saveProject({ ...project, collaborators });
          broadcastToProject(projectId, 'collaborators_updated', { collaborators: saved.collaborators });
          return sendJson(res, 200, { collaborators: saved.collaborators });
        }

        if (req.method === 'DELETE' && subRoute.startsWith('collaborators/')) {
          const collabEmail = decodeURIComponent(subRoute.slice('collaborators/'.length)).toLowerCase();
          const project = getProject(projectId);
          if (!project) return sendJson(res, 404, { error: 'Project not found' });
          const accessRole = resolveProjectAccess(project, reqUser, shareToken);
          if (accessRole !== 'owner' && accessRole !== 'edit') {
            return sendJson(res, 403, { error: 'Permission denied to remove collaborators.' });
          }
          const collaborators = (project.collaborators || []).filter(c => c.email.toLowerCase() !== collabEmail);
          const saved = saveProject({ ...project, collaborators });
          broadcastToProject(projectId, 'collaborators_updated', { collaborators: saved.collaborators });
          return sendJson(res, 200, { collaborators: saved.collaborators });
        }
      }

      // TeX Live Compilation Endpoint
      if (req.method === 'POST' && pathname === '/api/compile') {
        const body = await readJsonBody(req);
        const result = await runTexCompile({
          files: body.files || {},
          engine: body.engine || 'pdflatex',
          mainFile: body.mainFile || 'main.tex'
        });
        return sendJson(res, 200, result);
      }

      // Real LLM AI Compositor Endpoint
      if (req.method === 'POST' && pathname === '/api/ai/compose') {
        const body = await readJsonBody(req);
        const result = await runAiCompose(body);
        return sendJson(res, result.success ? 200 : (result.needsApiKey ? 200 : 400), result);
      }

      return sendJson(res, 404, { error: 'API endpoint not found' });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  // --- STATIC FILE SERVING ---
  let decodedPath = '/';
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('Bad Request');
    return;
  }

  const isRootRequest = decodedPath === '/' || decodedPath === '';
  let reqPath;
  if (isRootRequest) {
    const hasShareOrGuest = parsedUrl.searchParams.has('project') || parsedUrl.searchParams.has('guest');
    const sessionUser = getUserByToken(getAuthToken(req));
    reqPath = (sessionUser || hasShareOrGuest) ? 'index.html' : 'landing.html';
  } else {
    reqPath = decodedPath.replace(/^\/+/, '');
  }
  const resolvedPath = path.resolve(ROOT_DIR, reqPath);

  if (resolvedPath !== ROOT_DIR && !resolvedPath.startsWith(ROOT_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  // Prevent serving backend source code, server data directory, or git metadata via static HTTP
  const relFromRoot = path.relative(ROOT_DIR, resolvedPath).replace(/\\/g, '/');
  if (relFromRoot === 'serve.js' || relFromRoot.startsWith('server/') || relFromRoot.startsWith('.git')) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  const ext = path.extname(resolvedPath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';

  fs.readFile(resolvedPath, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT' || err.code === 'EISDIR') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('File Not Found');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Server Error');
      }
      return;
    }

    res.writeHead(200, { 'Content-Type': contentType });
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`Latexleaf Full-Stack Server active at http://localhost:${PORT} (TeX Live: ${defaultTexPath || 'Browser Fallback'})`);
});
