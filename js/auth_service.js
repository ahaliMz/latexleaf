// ========================================================================
// Latexleaf Authentication & Student Tier Service
// ========================================================================
// Supports local session persistence + automatic student .edu verification.
// Ready to connect to Firebase Authentication when credentials are provided.

import { firebaseConfig, isFirebaseConfigured } from './firebase_config.js';

const STORAGE_KEY = 'latexleaf_current_user';

export class AuthService {
  constructor() {
    this.currentUser = null;
    this.listeners = [];
    this.init();
  }

  init() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        this.currentUser = JSON.parse(saved);
      } else {
        // Default guest researcher session
        this.currentUser = {
          name: 'Academic Researcher',
          email: 'researcher@stanford.edu',
          avatar: 'assets/avatar.jpg',
          isStudent: true,
          institution: 'Stanford University',
          tier: 'Academic Unlimited Free'
        };
        this.saveUser();
      }
    } catch (e) {
      console.warn('Could not read user from storage', e);
    }
  }

  /**
   * Checks if an email belongs to an educational institution (.edu, .ac.*, etc.)
   */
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

  saveUser() {
    try {
      if (this.currentUser) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.currentUser));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
      this.notify();
    } catch (e) {
      console.warn('Storage save failed', e);
    }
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
      try {
        cb(this.currentUser);
      } catch (e) {
        console.error('Auth listener error', e);
      }
    }
  }

  async login(email, password) {
    // If Firebase is configured with real credentials, connect to Firebase Auth
    if (isFirebaseConfigured() && window.firebase && window.firebase.auth) {
      try {
        const res = await window.firebase.auth().signInWithEmailAndPassword(email, password);
        const fbUser = res.user;
        const isStudent = this.isStudentEmail(fbUser.email);
        this.currentUser = {
          uid: fbUser.uid,
          name: fbUser.displayName || email.split('@')[0],
          email: fbUser.email,
          avatar: fbUser.photoURL || 'assets/avatar.jpg',
          isStudent: isStudent,
          tier: isStudent ? 'Academic Unlimited Free (.edu)' : 'Standard Free'
        };
        this.saveUser();
        return { success: true, user: this.currentUser };
      } catch (err) {
        return { success: false, message: err.message };
      }
    }

    // Local / Offline authentication mode
    if (!email || !password) {
      return { success: false, message: 'Please provide both email and password.' };
    }

    const isStudent = this.isStudentEmail(email);
    const domain = email.split('@')[1] || 'University';
    const institutionName = domain.replace(/\.(edu|ac|com|org).*/i, '').toUpperCase();

    this.currentUser = {
      name: email.split('@')[0].replace(/[._-]/g, ' '),
      email: email,
      avatar: 'assets/avatar.jpg',
      isStudent: isStudent,
      institution: isStudent ? `${institutionName} Institution` : 'Academic Team',
      tier: isStudent ? 'Academic Unlimited Free (.edu)' : 'Standard Tier'
    };

    this.saveUser();
    return { success: true, user: this.currentUser };
  }

  async signup(name, email, password) {
    if (!name || !email || !password) {
      return { success: false, message: 'All fields are required.' };
    }

    if (password.length < 6) {
      return { success: false, message: 'Password must be at least 6 characters.' };
    }

    const isStudent = this.isStudentEmail(email);
    const domain = email.split('@')[1] || 'University';
    const institutionName = domain.replace(/\.(edu|ac|com|org).*/i, '').toUpperCase();

    // Firebase flow if configured
    if (isFirebaseConfigured() && window.firebase && window.firebase.auth) {
      try {
        const res = await window.firebase.auth().createUserWithEmailAndPassword(email, password);
        await res.user.updateProfile({ displayName: name });
        this.currentUser = {
          uid: res.user.uid,
          name: name,
          email: email,
          avatar: 'assets/avatar.jpg',
          isStudent: isStudent,
          institution: isStudent ? `${institutionName} Institution` : 'Academic Team',
          tier: isStudent ? 'Academic Unlimited Free (.edu)' : 'Standard Free'
        };
        this.saveUser();
        return { success: true, user: this.currentUser };
      } catch (err) {
        return { success: false, message: err.message };
      }
    }

    // Local authentication fallback
    this.currentUser = {
      name: name,
      email: email,
      avatar: 'assets/avatar.jpg',
      isStudent: isStudent,
      institution: isStudent ? `${institutionName} Institution` : 'Independent Researcher',
      tier: isStudent ? 'Academic Unlimited Free (.edu)' : 'Standard Free'
    };

    this.saveUser();
    return { success: true, user: this.currentUser };
  }

  logout() {
    if (isFirebaseConfigured() && window.firebase && window.firebase.auth) {
      try {
        window.firebase.auth().signOut();
      } catch (e) {}
    }
    this.currentUser = null;
    this.saveUser();
  }
}
