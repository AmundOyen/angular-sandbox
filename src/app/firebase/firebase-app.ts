import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';

/**
 * The Firebase web app config. These values identify the project; they are not secrets. Access to
 * data is controlled by the security rules in `firestore.rules`.
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyA2JoCgJBcL9LT-3UWsReF-78nC5wd4VRQ',
  authDomain: 'angular-sandbox-de45f.firebaseapp.com',
  projectId: 'angular-sandbox-de45f',
  storageBucket: 'angular-sandbox-de45f.firebasestorage.app',
  messagingSenderId: '3306643952',
  appId: '1:3306643952:web:fdb40e895f5f667a3e3d35',
  measurementId: 'G-7PTG2S9MVF',
} as const;

/**
 * The app's Firebase instance, created on first use. Only import this module dynamically, so
 * the Firebase SDK stays out of the initial bundle.
 */
export function firebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
}
