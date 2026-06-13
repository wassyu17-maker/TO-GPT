# TO-GPT (Ujiin)

Aplikasi tryout UKMPPD berbasis Vite dan vanilla JavaScript.

## Fitur

- Admin memasukkan bank soal manual berdasarkan stase dan paket.
- Pengguna mengerjakan tryout dengan timer otomatis.
- Review jawaban per soal dan analisis per submateri.
- Profil serta riwayat hasil pengguna.
- Firebase Authentication, Cloud Firestore, dan Firebase Hosting.
- Fallback `localStorage` selama Firebase belum dikonfigurasi.

## Menjalankan Lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:5173`.

## Menghubungkan Firebase

1. Buat Firebase project dan tambahkan Web App.
2. Aktifkan Authentication provider:
   - Anonymous
   - Email/Password
3. Buat Cloud Firestore database.
4. Salin konfigurasi Web App ke `src/firebase-config.js`.
5. Buat pengguna admin melalui Firebase Authentication.
6. Salin UID pengguna admin tersebut.
7. Di Firestore, buat dokumen `admins/{UID}` dengan field:

```json
{
  "active": true,
  "email": "email-admin@example.com"
}
```

8. Salin `.firebaserc.example` menjadi `.firebaserc`, lalu ganti project ID.
9. Deploy rules dan aplikasi:

```bash
npm run build
npx firebase-tools login
npx firebase-tools deploy
```

Firebase Web API key bukan password atau server secret. Keamanan data ditentukan
oleh Authentication dan aturan di `firestore.rules`.

## Struktur Data Firestore

- `admins/{uid}`: daftar admin aktif.
- `users/{uid}`: nama profil pengguna.
- `questions/{questionId}`: bank soal bersama.
- `results/{resultId}`: hasil tryout milik masing-masing pengguna.

## GitHub

```bash
git init
git add .
git commit -m "Add Firebase-backed Ujiin app"
git branch -M main
git remote add origin URL_REPOSITORY_GITHUB
git push -u origin main
```
