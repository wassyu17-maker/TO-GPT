export const firebaseConfig = {
  apiKey: "AIzaSyAVMsiNW5ATnhQijMso3Q75DnlcuGb_28M",
  authDomain: "to-gpt.firebaseapp.com",
  projectId: "to-gpt",
  storageBucket: "to-gpt.firebasestorage.app",
  messagingSenderId: "182299627896",
  appId: "1:182299627896:web:8f35e08f265d134a94f88d",
};

export const isFirebaseConfigured = Object.values(firebaseConfig).every(
  (value) => value && !value.startsWith("PASTE_")
);
