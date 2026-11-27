import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore, type Firestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app: FirebaseApp = initializeApp(firebaseConfig);

export const db: Firestore = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth: Auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const FIREBASE_PROJECT_ID: string = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID: string = firebaseConfig.firestoreDatabaseId;

let connectionTested = false;

export async function testFirestoreConnection(): Promise<void> {
  if (connectionTested) {
    return;
  }
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore connection failed: the client is offline. Check Firebase configuration.');
    }
    // Expected permission-denied on /test/connection confirms live server reachability.
  }
}

if (typeof window !== 'undefined') {
  void testFirestoreConnection();
}
