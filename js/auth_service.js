// Latexleaf Authentication, Recovery Key & Student .edu Verification Service
// Connects to /api/auth/* persistent backend with scrypt password hashing & expiring sessions.

const TOKEN_KEY = 'latexleaf_auth_token';
const USER_CACHE_KEY = 'latexleaf_current_user';

export class AuthService {
  constructor() {
    this.currentUser = null;
    this.token = null;
    this.listeners = [];
    this.readyPromise = this.init();
  }

  async init() {
    try {
      if (typeof localStorage !== 'undefined') {
        this.token = localStorage.getItem(TOKEN_KEY) || null;
        if (!this.token) {
          localStorage.removeItem(USER_CACHE_KEY);
          this.currentUser = null;
        }
      }

      if (typeof fetch !== 'undefined') {
        const headers = this.token ? { Authorization: `Bearer ${this.token}` } : {};
        const res = await fetch('/api/auth/me', {
          headers,
          credentials: 'same-origin'
        });
        if (res.ok) {
          const data = await res.json();
          this.currentUser = data.user || null;
          if (!this.currentUser) {
            this.token = null;
          } else if (data.token) {
            this.token = data.token;
          }
          this.persistCache();
          this.notify();
        } else {
          this.token = null;
          this.currentUser = null;
          this.persistCache();
          this.notify();
        }
      }
    } catch (e) {
      console.warn('Auth initialization check skipped:', e.message);
      this.token = null;
      this.currentUser = null;
      this.persistCache();
      this.notify();
    }
  }

  isStudentEmail(email) {
    if (!email || !email.includes('@')) return false;
    const domain = email.trim().toLowerCase().split('@').pop() || '';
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

  persistCache() {
    try {
      if (typeof localStorage === 'undefined') return;
      if (this.token) localStorage.setItem(TOKEN_KEY, this.token);
      else localStorage.removeItem(TOKEN_KEY);

      if (this.currentUser) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(this.currentUser));
      else localStorage.removeItem(USER_CACHE_KEY);
    } catch {}
  }

  onAuthStateChanged(callback) {
    this.listeners.push(callback);
    callback(this.currentUser);
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }

  notify() {
    for (const cb of this.listeners) {
      try { cb(this.currentUser); } catch (e) { console.error('Auth listener error:', e); }
    }
  }

  async login(email, password) {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, message: data.message || 'Invalid credentials.' };
      }
      this.token = data.token;
      this.currentUser = data.user;
      this.persistCache();
      this.notify();
      return { success: true, user: this.currentUser };
    } catch {
      return { success: false, message: 'Unable to reach authentication server.' };
    }
  }

  async signup(name, email, password) {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, message: data.message || 'Registration failed.' };
      }
      this.token = data.token;
      this.currentUser = data.user;
      this.persistCache();
      this.notify();
      return { success: true, user: this.currentUser };
    } catch {
      return { success: false, message: 'Unable to reach registration server.' };
    }
  }

  async logout() {
    if (typeof fetch !== 'undefined') {
      try {
        const headers = this.token ? { Authorization: `Bearer ${this.token}` } : {};
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers,
          credentials: 'same-origin'
        });
      } catch {}
    }
    this.token = null;
    this.currentUser = null;
    this.persistCache();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('latexleaf_active_project');
        localStorage.removeItem('latexleaf_active_project_id');
        localStorage.removeItem('latexleaf_workspace_v2');
        localStorage.removeItem('latexleaf_active_project_v2');
      }
    } catch {}
    this.notify();
  }

  async generateRecoveryKey() {
    if (!this.token) return { success: false, message: 'Please sign in first.' };
    try {
      const res = await fetch('/api/auth/recovery-key', {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}` }
      });
      const data = await res.json();
      if (res.ok && data.success) {
        this.currentUser = data.user;
        this.persistCache();
        this.notify();
        return { success: true, recoveryKey: data.recoveryKey };
      }
      return { success: false, message: data.message || 'Failed to generate recovery key.' };
    } catch {
      return { success: false, message: 'Unable to reach server.' };
    }
  }

  async recoverPassword({ email, recoveryKey, newPassword }) {
    try {
      const res = await fetch('/api/auth/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, recoveryKey, newPassword })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, message: data.message || 'Password recovery failed.' };
      }
      this.token = data.token;
      this.currentUser = data.user;
      this.persistCache();
      this.notify();
      return { success: true, user: this.currentUser, message: data.message };
    } catch {
      return { success: false, message: 'Unable to reach server.' };
    }
  }

  async updateProfile({ name, email, institution, department, roleTitle, orcid, bio, avatar }) {
    if (!this.token) {
      return { success: false, message: 'Please sign in first to save profile changes.' };
    }
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.token}`
        },
        body: JSON.stringify({ name, email, institution, department, roleTitle, orcid, bio, avatar })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        return { success: false, message: data.message || 'Profile update failed.' };
      }
      this.currentUser = data.user;
      this.persistCache();
      this.notify();
      return { success: true, user: this.currentUser };
    } catch {
      return { success: false, message: 'Unable to reach server for profile update.' };
    }
  }

  async changePassword({ currentPassword, newPassword }) {
    if (!this.token) {
      return { success: false, message: 'Please sign in first.' };
    }
    try {
      const res = await fetch('/api/auth/password', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.token}`
        },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const data = await res.json();
      return { success: Boolean(res.ok && data.success), message: data.message || 'Password update failed.' };
    } catch {
      return { success: false, message: 'Unable to reach server for password update.' };
    }
  }

  async listSessions() {
    if (!this.token) return { success: false, sessions: [] };
    try {
      const res = await fetch('/api/auth/sessions', {
        headers: { Authorization: `Bearer ${this.token}` }
      });
      const data = await res.json();
      return res.ok ? data : { success: false, sessions: [] };
    } catch {
      return { success: false, sessions: [] };
    }
  }

  async revokeSession(sessionId) {
    if (!this.token) return { success: false, message: 'Not signed in.' };
    try {
      const res = await fetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${this.token}` }
      });
      return await res.json();
    } catch {
      return { success: false, message: 'Unable to reach server.' };
    }
  }

  async revokeOtherSessions() {
    if (!this.token) return { success: false, message: 'Not signed in.' };
    try {
      const res = await fetch('/api/auth/sessions/revoke-others', {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}` }
      });
      return await res.json();
    } catch {
      return { success: false, message: 'Unable to reach server.' };
    }
  }

  async deleteAccount(password) {
    if (!this.token) return { success: false, message: 'Please sign in first.' };
    try {
      const res = await fetch('/api/auth/account', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.token}`
        },
        body: JSON.stringify({ password })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        this.token = null;
        this.currentUser = null;
        this.persistCache();
        this.notify();
      }
      return data;
    } catch {
      return { success: false, message: 'Unable to reach server.' };
    }
  }

  async lookupUsers(query) {
    if (!this.token || !query || query.trim().length < 2) return [];
    try {
      const res = await fetch(`/api/users/lookup?q=${encodeURIComponent(query.trim())}`, {
        headers: { Authorization: `Bearer ${this.token}` }
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.users || [];
    } catch {
      return [];
    }
  }

  async claimGuestProject(projectId) {
    if (!this.token || !projectId) return { success: false };
    try {
      const res = await fetch('/api/auth/claim-project', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.token}`
        },
        body: JSON.stringify({ projectId })
      });
      return await res.json();
    } catch {
      return { success: false };
    }
  }
}
