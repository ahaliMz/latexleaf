// Persistent Local JSON Store for Users, Sessions & Multi-Project Workspaces
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const DATA_DIR = path.resolve(process.cwd(), 'server', 'data');
const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

function ensureDirs() {
  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
  if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]', 'utf-8');
  if (!fs.existsSync(SESSIONS_FILE)) fs.writeFileSync(SESSIONS_FILE, '{}', 'utf-8');
}

function readJson(filePath, fallback) {
  try {
    ensureDirs();
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDirs();
  const rand = crypto.randomBytes(4).toString('hex');
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${rand}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

// Check domain part only for institutional academic emails
export function isStudentEmail(email) {
  if (!email || !String(email).includes('@')) return false;
  const domain = String(email).trim().toLowerCase().split('@').pop() || '';
  return (
    domain.endsWith('.edu') ||
    domain.includes('.edu.') ||
    domain.includes('.ac.') ||
    domain.endsWith('.ac.uk') ||
    domain.endsWith('.edu.bd') ||
    domain.endsWith('.ac.in') ||
    domain.endsWith('.edu.au')
  );
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  return keyBuf.length === derived.length && crypto.timingSafeEqual(derived, keyBuf);
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, recoveryHash, ...safe } = user;
  safe.hasRecoveryKey = Boolean(recoveryHash);
  return safe;
}

// --- AUTHENTICATION ---
export function registerUser({ name, email, password }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
    return { success: false, message: 'Valid name and email are required.' };
  }
  if (cleanPass.length < 6) {
    return { success: false, message: 'Password must be at least 6 characters.' };
  }

  const users = readJson(USERS_FILE, []);
  if (users.some(u => u.email === cleanEmail)) {
    return { success: false, message: 'An account with this email already exists.' };
  }

  const isStudent = isStudentEmail(cleanEmail);
  const domain = cleanEmail.split('@')[1] || 'Institution';
  const inst = domain.replace(/\.(edu|ac|com|org).*/i, '').toUpperCase();

  const user = {
    id: 'usr_' + crypto.randomBytes(8).toString('hex'),
    name: cleanName,
    email: cleanEmail,
    avatar: 'assets/avatar.jpg',
    isStudent,
    institution: isStudent ? `${inst} Academic` : 'Independent Researcher',
    department: '',
    tier: isStudent ? 'Academic Unlimited (.edu)' : 'Standard Account',
    passwordHash: hashPassword(cleanPass),
    createdAt: Date.now()
  };

  users.push(user);
  writeJsonAtomic(USERS_FILE, users);

  const token = createSession(user.id);
  return { success: true, token, user: sanitizeUser(user) };
}

export function loginUser({ email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');

  if (!cleanEmail || !cleanPass) {
    return { success: false, message: 'Email and password are required.' };
  }

  const users = readJson(USERS_FILE, []);
  const user = users.find(u => u.email === cleanEmail);
  if (!user || !verifyPassword(cleanPass, user.passwordHash)) {
    return { success: false, message: 'Invalid email or password.' };
  }

  const token = createSession(user.id);
  return { success: true, token, user: sanitizeUser(user) };
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function createSession(userId) {
  const sessions = readJson(SESSIONS_FILE, {});
  const now = Date.now();
  // Prune expired sessions
  for (const [k, s] of Object.entries(sessions)) {
    if (!s || (now - (s.createdAt || 0)) > SESSION_TTL_MS) delete sessions[k];
  }
  const token = crypto.randomBytes(24).toString('hex');
  sessions[token] = { userId, createdAt: now };
  writeJsonAtomic(SESSIONS_FILE, sessions);
  return token;
}

export function getUserByToken(token) {
  if (!token) return null;
  const sessions = readJson(SESSIONS_FILE, {});
  const session = sessions[token];
  if (!session) return null;
  if ((Date.now() - (session.createdAt || 0)) > SESSION_TTL_MS) {
    delete sessions[token];
    writeJsonAtomic(SESSIONS_FILE, sessions);
    return null;
  }
  const users = readJson(USERS_FILE, []);
  return sanitizeUser(users.find(u => u.id === session.userId) || null);
}

export function logoutToken(token) {
  if (!token) return;
  const sessions = readJson(SESSIONS_FILE, {});
  if (token in sessions) {
    delete sessions[token];
    writeJsonAtomic(SESSIONS_FILE, sessions);
  }
}

export function updateUserProfile(token, { name, email, institution, department, avatar }) {
  if (!token) return { success: false, message: 'Authentication required.' };
  const sessions = readJson(SESSIONS_FILE, {});
  const session = sessions[token];
  if (!session) return { success: false, message: 'Session expired. Please sign in again.' };

  const users = readJson(USERS_FILE, []);
  const user = users.find(u => u.id === session.userId);
  if (!user) return { success: false, message: 'User account not found.' };

  if (typeof email === 'string' && email.trim()) {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) return { success: false, message: 'Valid email address is required.' };
    if (cleanEmail !== user.email && users.some(u => u.email === cleanEmail && u.id !== user.id)) {
      return { success: false, message: 'Another account already uses that email.' };
    }
    user.email = cleanEmail;
    user.isStudent = isStudentEmail(cleanEmail);
    user.tier = user.isStudent ? 'Academic Unlimited (.edu)' : 'Standard Account';
  }

  if (typeof name === 'string' && name.trim()) {
    user.name = name.trim();
  }
  if (typeof institution === 'string') {
    user.institution = institution.trim() || (user.isStudent ? 'Academic Institution' : 'Independent Researcher');
  }
  if (typeof department === 'string') {
    user.department = department.trim();
  }
  if (typeof avatar === 'string' && avatar.trim()) {
    user.avatar = avatar.trim();
  }
  user.updatedAt = Date.now();

  writeJsonAtomic(USERS_FILE, users);
  return { success: true, user: sanitizeUser(user) };
}

export function changeUserPassword(token, { currentPassword, newPassword }) {
  if (!token) return { success: false, message: 'Authentication required.' };
  const sessions = readJson(SESSIONS_FILE, {});
  const session = sessions[token];
  if (!session) return { success: false, message: 'Session expired. Please sign in again.' };

  const users = readJson(USERS_FILE, []);
  const user = users.find(u => u.id === session.userId);
  if (!user) return { success: false, message: 'User account not found.' };

  if (!verifyPassword(currentPassword, user.passwordHash)) {
    return { success: false, message: 'Current password is incorrect.' };
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return { success: false, message: 'New password must be at least 6 characters.' };
  }

  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = Date.now();
  writeJsonAtomic(USERS_FILE, users);
  return { success: true, message: 'Password updated successfully.' };
}

export function generateRecoveryKey(token) {
  if (!token) return { success: false, message: 'Authentication required.' };
  const sessions = readJson(SESSIONS_FILE, {});
  const session = sessions[token];
  if (!session) return { success: false, message: 'Session expired. Please sign in again.' };

  const users = readJson(USERS_FILE, []);
  const user = users.find(u => u.id === session.userId);
  if (!user) return { success: false, message: 'User account not found.' };

  const rawCode = crypto.randomBytes(6).toString('hex').toUpperCase().match(/.{1,4}/g).join('-');
  user.recoveryHash = hashPassword(rawCode);
  user.updatedAt = Date.now();
  writeJsonAtomic(USERS_FILE, users);
  return { success: true, recoveryKey: rawCode, user: sanitizeUser(user) };
}

export function recoverPasswordWithKey({ email, recoveryKey, newPassword }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanKey = String(recoveryKey || '').trim().toUpperCase();
  if (!cleanEmail || !cleanKey) {
    return { success: false, message: 'Email and Recovery Key are required.' };
  }
  if (typeof newPassword !== 'string' || newPassword.length < 6) {
    return { success: false, message: 'New password must be at least 6 characters.' };
  }

  const users = readJson(USERS_FILE, []);
  const user = users.find(u => u.email === cleanEmail);
  if (!user || !user.recoveryHash || !verifyPassword(cleanKey, user.recoveryHash)) {
    return { success: false, message: 'Invalid email or recovery key.' };
  }

  user.passwordHash = hashPassword(newPassword);
  user.updatedAt = Date.now();
  writeJsonAtomic(USERS_FILE, users);
  const token = createSession(user.id);
  return { success: true, token, user: sanitizeUser(user), message: 'Password reset and signed in.' };
}

// --- PROJECTS ---
function getProjectPath(projectId) {
  const safeId = String(projectId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) throw new Error('Invalid project id');
  return path.join(PROJECTS_DIR, `${safeId}.json`);
}

export function listProjects(user = null) {
  ensureDirs();
  const files = fs.readdirSync(PROJECTS_DIR).filter(f => f.endsWith('.json'));
  const summaries = [];
  const userEmail = user?.email ? user.email.toLowerCase() : '';
  for (const f of files) {
    try {
      const p = JSON.parse(fs.readFileSync(path.join(PROJECTS_DIR, f), 'utf-8'));
      const isOwned = !p.ownerId || (user && p.ownerId === user.id);
      const isCollab = Boolean(userEmail && Array.isArray(p.collaborators) &&
        p.collaborators.some(c => String(c.email || '').toLowerCase() === userEmail));
      if (!isOwned && !isCollab) continue;

      summaries.push({
        id: p.id,
        name: p.name,
        templateId: p.templateId || 'custom',
        engine: p.engine || 'pdflatex',
        fileCount: Object.keys(p.files || {}).filter(k => !k.endsWith('.gitkeep')).length,
        updatedAt: p.updatedAt || p.createdAt || Date.now(),
        ownerName: p.ownerName || 'Workspace Owner',
        collaboratorsCount: (p.collaborators || []).length,
        accessRole: isOwned ? 'owner' : (p.collaborators.find(c => String(c.email || '').toLowerCase() === userEmail)?.role || 'view')
      });
    } catch {}
  }
  summaries.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return summaries;
}

export function resolveProjectAccess(project, user = null, shareToken = '') {
  if (!project) return null;
  if (user && project.ownerId && project.ownerId === user.id) return 'owner';

  const userEmail = user?.email ? user.email.toLowerCase() : '';
  if (userEmail && Array.isArray(project.collaborators)) {
    const collab = project.collaborators.find(c => String(c.email || '').toLowerCase() === userEmail);
    if (collab) return collab.role === 'view' ? 'view' : 'edit';
  }

  if (shareToken && project.shareToken && shareToken === project.shareToken) {
    return project.shareAccess === 'view' ? 'view' : 'edit';
  }

  if (!project.ownerId) return 'edit';
  return null;
}

export function getProject(projectId) {
  try {
    const pPath = getProjectPath(projectId);
    if (!fs.existsSync(pPath)) return null;
    return JSON.parse(fs.readFileSync(pPath, 'utf-8'));
  } catch {
    return null;
  }
}

export function saveProject(project) {
  if (!project || !project.id) throw new Error('Project id is required');
  const pPath = getProjectPath(project.id);
  const existing = getProject(project.id);

  const normalized = {
    ...(existing || {}),
    ...project,
    shareToken: project.shareToken || existing?.shareToken || crypto.randomBytes(12).toString('hex'),
    collaborators: Array.isArray(project.collaborators) ? project.collaborators : (existing?.collaborators || []),
    history: Array.isArray(project.history) ? project.history : (existing?.history || []),
    comments: Array.isArray(project.comments) ? project.comments : (existing?.comments || []),
    createdAt: existing?.createdAt || project.createdAt || Date.now(),
    updatedAt: Date.now()
  };

  writeJsonAtomic(pPath, normalized);
  return normalized;
}

export function createProject(payload, ownerUser = null) {
  const id = payload.id || ('proj_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'));
  const shareToken = crypto.randomBytes(12).toString('hex');
  const now = Date.now();
  const files = payload.files && typeof payload.files === 'object' ? payload.files : { 'main.tex': '\\documentclass{article}\n\\begin{document}\nHello Latexleaf.\n\\end{document}\n' };

  const project = {
    id,
    name: payload.name || 'Untitled Project',
    templateId: payload.templateId || 'blank',
    engine: payload.engine || 'pdflatex',
    mainFile: payload.mainFile || 'main.tex',
    activeFile: payload.activeFile || payload.mainFile || Object.keys(files)[0] || 'main.tex',
    openTabs: payload.openTabs || [payload.activeFile || payload.mainFile || 'main.tex'],
    ownerId: ownerUser?.id || null,
    ownerName: ownerUser?.name || payload.ownerName || 'Workspace Owner',
    ownerEmail: ownerUser?.email || payload.ownerEmail || '',
    shareToken,
    shareAccess: payload.shareAccess || 'edit',
    collaborators: [],
    comments: [],
    history: [
      {
        id: 'snap_' + now,
        timestamp: now,
        title: 'Project Created',
        author: ownerUser?.name || 'Workspace Owner',
        files: JSON.parse(JSON.stringify(files))
      }
    ],
    files,
    createdAt: now,
    updatedAt: now
  };

  return saveProject(project);
}

export function deleteProject(projectId) {
  const pPath = getProjectPath(projectId);
  if (!fs.existsSync(pPath)) return false;
  fs.unlinkSync(pPath);
  return true;
}
