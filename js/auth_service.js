// Latexleaf Authentication & Student .edu Verification Service
// Connects to /api/auth/* persistent backend (with optional Firebase Auth support).

import { isFirebaseConfigured } from './firebase_config.js';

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
        this.token = localStorage.getItem(TOKEN_KEY);
        const cached = localStorage.getItem(USER_CACHE_KEY);
        if (cached) {
          this.currentUser = JSON.parse(cached);
          this.notify();
        }
      }

      if (this.token && typeof fetch !== 'undefined') {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${this.token}` }
        });
        if (res.ok) {
          const data = await res.json();
          this.currentUser = data.user || null;
          if (!this.currentUser) {
            this.token = null;
            localStorage.removeItem(TOKEN_KEY);
          }
          this.persistCache();
          this.notify();
        }
      }
    } catch (e) {
      console.warn('Auth initialization check skipped:', e.message);
    }
  }

  isStudentEmail(email) {
    if (!email) return false;
    const lower = email.trim().toLowerCase();
    return (
      lower.endsWith('.edu') ||
      lower.includes('.edu.') ||
      lower.includes('.ac.') ||
      lower.endsWith('.ac.uk') ||
      lower.endsWith('.edu.bd') ||
      lower.endsWith('.ac.in') ||
      lower.endsWith('.edu.au')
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
    if (isFirebaseConfigured() && window.firebase?.auth) {
      try {
        const res = await window.firebase.auth().signInWithEmailAndPassword(email, password);
        const fbUser = res.user;
        const isStudent = this.isStudentEmail(fbUser.email);
        this.currentUser = {
          uid: fbUser.uid,
          name: fbUser.displayName || email.split('@')[0],
          email: fbUser.email,
          avatar: fbUser.photoURL || 'assets/avatar.jpg',
          isStudent,
          tier: isStudent ? 'Academic Unlimited (.edu)' : 'Standard Account'
        };
        this.persistCache();
        this.notify();
        return { success: true, user: this.currentUser };
      } catch (err) {
        return { success: false, message: err.message };
      }
    }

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
    if (isFirebaseConfigured() && window.firebase?.auth) {
      try {
        const res = await window.firebase.auth().createUserWithEmailAndPassword(email, password);
        await res.user.updateProfile({ displayName: name });
        const isStudent = this.isStudentEmail(email);
        this.currentUser = {
          uid: res.user.uid,
          name,
          email,
          avatar: 'assets/avatar.jpg',
          isStudent,
          tier: isStudent ? 'Academic Unlimited (.edu)' : 'Standard Account'
        };
        this.persistCache();
        this.notify();
        return { success: true, user: this.currentUser };
      } catch (err) {
        return { success: false, message: err.message };
      }
    }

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
    if (isFirebaseConfigured() && window.firebase?.auth) {
      try { await window.firebase.auth().signOut(); } catch {}
    }
    if (this.token && typeof fetch !== 'undefined') {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.token}` }
        });
      } catch {}
    }
    this.token = null;
    this.currentUser = null;
    this.persistCache();
    this.notify();
  }

  async updateProfile({ name, email, institution, department, avatar }) {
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
        body: JSON.stringify({ name, email, institution, department, avatar })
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
}
