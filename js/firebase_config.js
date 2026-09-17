// ========================================================================
// Latexleaf Firebase Configuration
// ========================================================================
// Please paste your Firebase Project credentials below when you have them.
// How to get credentials:
// 1. Open Firebase Console: https://console.firebase.google.com/
// 2. Select / Create your Project.
// 3. Go to Project Settings -> General -> "Your apps" -> Select Web App (</>).
// 4. Copy the firebaseConfig keys and paste them below.
// ========================================================================

export const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "your-project-id.firebaseapp.com",
  projectId: "your-project-id",
  storageBucket: "your-project-id.appspot.com",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef1234567890"
};

/**
 * Checks whether live Firebase credentials have been configured
 */
export function isFirebaseConfigured() {
  return (
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.includes('YOUR_FIREBASE_API_KEY') &&
    firebaseConfig.projectId &&
    !firebaseConfig.projectId.includes('your-project-id')
  );
}
