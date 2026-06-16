import { initializeApp } from "firebase/app";
import {
  browserLocalPersistence,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

const LOCAL_QUESTIONS_KEY = "manualQuestions";
const LOCAL_NAME_KEY = "ujiinUserName";
const LOCAL_HISTORY_KEY = "ujiinResultHistory";

let auth = null;
let db = null;
let currentUser = null;

function readLocalArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function waitForAuthState() {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      resolve(user);
    });
  });
}

async function ensureUser() {
  if (!isFirebaseConfigured) return null;
  if (currentUser) return currentUser;

  const credential = await signInAnonymously(auth);
  currentUser = credential.user;
  return currentUser;
}

async function deleteCollectionDocuments(name, predicate = () => true) {
  const snapshot = await getDocs(collection(db, name));
  const matchingDocs = snapshot.docs.filter((item) => predicate(item.data()));

  for (let index = 0; index < matchingDocs.length; index += 450) {
    const batch = writeBatch(db);
    matchingDocs.slice(index, index + 450).forEach((item) => batch.delete(item.ref));
    await batch.commit();
  }
}

export async function initializeFirebaseService() {
  if (!isFirebaseConfigured) {
    return { mode: "local", user: null, isAdmin: true };
  }

  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  await setPersistence(auth, browserLocalPersistence);
  currentUser = await waitForAuthState();

  if (!currentUser) {
    currentUser = await ensureUser();
  }

  return {
    mode: "firebase",
    user: currentUser,
    isAdmin: await isCurrentUserAdmin(),
  };
}

export function getDataMode() {
  return isFirebaseConfigured ? "firebase" : "local";
}

export function getCurrentUser() {
  return currentUser;
}

export async function getProfileName() {
  if (!isFirebaseConfigured) {
    return String(localStorage.getItem(LOCAL_NAME_KEY) || "").trim();
  }

  const user = await ensureUser();
  const profile = await getDoc(doc(db, "users", user.uid));
  return profile.exists()
    ? String(profile.data().name || "").trim()
    : String(localStorage.getItem(LOCAL_NAME_KEY) || "").trim();
}

export async function saveProfileName(name) {
  const normalizedName = String(name || "").trim();
  localStorage.setItem(LOCAL_NAME_KEY, normalizedName);

  if (!isFirebaseConfigured) {
    return;
  }

  const user = await ensureUser();
  await setDoc(
    doc(db, "users", user.uid),
    {
      name: normalizedName,
      email: user.email || null,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}

export async function loadQuestions() {
  if (!isFirebaseConfigured) {
    return readLocalArray(LOCAL_QUESTIONS_KEY);
  }

  const snapshot = await getDocs(collection(db, "questions"));
  return snapshot.docs.map((item) => ({ ...item.data(), cloudId: item.id }));
}

export async function addQuestions(questions) {
  if (!isFirebaseConfigured) {
    const existing = readLocalArray(LOCAL_QUESTIONS_KEY);
    localStorage.setItem(LOCAL_QUESTIONS_KEY, JSON.stringify([...existing, ...questions]));
    return;
  }

  for (let index = 0; index < questions.length; index += 450) {
    const batch = writeBatch(db);
    questions.slice(index, index + 450).forEach((question) => {
      const reference = doc(collection(db, "questions"));
      batch.set(reference, {
        ...question,
        createdAt: new Date().toISOString(),
        createdBy: currentUser?.uid || null,
      });
    });
    await batch.commit();
  }
}

export async function clearQuestions() {
  if (!isFirebaseConfigured) {
    localStorage.setItem(LOCAL_QUESTIONS_KEY, "[]");
    return;
  }

  await deleteCollectionDocuments("questions");
}

export async function updateQuestion(question, updates) {
  if (!isFirebaseConfigured) {
    const key = String(question.id);
    const nextQuestions = readLocalArray(LOCAL_QUESTIONS_KEY).map((item) =>
      String(item.id) === key ? { ...item, ...updates, id: item.id } : item
    );
    localStorage.setItem(LOCAL_QUESTIONS_KEY, JSON.stringify(nextQuestions));
    return;
  }

  await updateDoc(doc(db, "questions", question.cloudId), {
    ...updates,
    updatedAt: new Date().toISOString(),
    updatedBy: currentUser?.uid || null,
  });
}

export async function deleteQuestion(question) {
  if (!isFirebaseConfigured) {
    const key = String(question.id);
    const nextQuestions = readLocalArray(LOCAL_QUESTIONS_KEY).filter(
      (item) => String(item.id) !== key
    );
    localStorage.setItem(LOCAL_QUESTIONS_KEY, JSON.stringify(nextQuestions));
    return;
  }

  await deleteDoc(doc(db, "questions", question.cloudId));
}

export async function loadMyHistory() {
  if (!isFirebaseConfigured) {
    const userName = await getProfileName();
    return readLocalArray(LOCAL_HISTORY_KEY).filter((item) => item.userName === userName);
  }

  const user = await ensureUser();
  const snapshot = await getDocs(
    query(collection(db, "results"), where("userId", "==", user.uid))
  );
  return snapshot.docs
    .map((item) => ({ ...item.data(), cloudId: item.id }))
    .filter((item) => item.userId === user.uid);
}

export async function saveResult(result) {
  if (!isFirebaseConfigured) {
    const existing = readLocalArray(LOCAL_HISTORY_KEY);
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify([result, ...existing]));
    return;
  }

  const user = await ensureUser();
  await addDoc(collection(db, "results"), {
    ...result,
    userId: user.uid,
  });
}

export async function clearMyHistory() {
  if (!isFirebaseConfigured) {
    const userName = await getProfileName();
    const remaining = readLocalArray(LOCAL_HISTORY_KEY).filter(
      (item) => item.userName !== userName
    );
    localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(remaining));
    return;
  }

  const user = await ensureUser();
  const snapshot = await getDocs(
    query(collection(db, "results"), where("userId", "==", user.uid))
  );

  for (let index = 0; index < snapshot.docs.length; index += 450) {
    const batch = writeBatch(db);
    snapshot.docs.slice(index, index + 450).forEach((item) => batch.delete(item.ref));
    await batch.commit();
  }
}

export async function isCurrentUserAdmin() {
  if (!isFirebaseConfigured) return true;
  if (!currentUser || currentUser.isAnonymous) return false;

  const admin = await getDoc(doc(db, "admins", currentUser.uid));
  return admin.exists() && admin.data().active !== false;
}

export async function loginAdmin(email, password) {
  if (!isFirebaseConfigured) return true;

  const credential = await signInWithEmailAndPassword(auth, email, password);
  currentUser = credential.user;

  if (!(await isCurrentUserAdmin())) {
    await signOut(auth);
    currentUser = null;
    await ensureUser();
    throw new Error("Akun ini belum terdaftar sebagai admin.");
  }

  return true;
}

export async function resetAdminPassword(email) {
  if (!isFirebaseConfigured) return;
  await sendPasswordResetEmail(auth, String(email || "").trim());
}

export async function logoutAdmin() {
  if (!isFirebaseConfigured) return;
  await signOut(auth);
  currentUser = null;
  await ensureUser();
}

export async function migrateLocalDataToFirebase() {
  if (!isFirebaseConfigured || !(await isCurrentUserAdmin())) {
    return { questions: 0, results: 0 };
  }

  const localQuestions = readLocalArray(LOCAL_QUESTIONS_KEY);
  const localResults = readLocalArray(LOCAL_HISTORY_KEY);

  if (localQuestions.length) {
    await addQuestions(localQuestions);
  }

  for (const result of localResults) {
    await addDoc(collection(db, "results"), {
      ...result,
      userId: currentUser.uid,
      migratedAt: new Date().toISOString(),
    });
  }

  return {
    questions: localQuestions.length,
    results: localResults.length,
  };
}
