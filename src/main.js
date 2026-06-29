import "./style.css";
import {
  addQuestions,
  clearMyHistory,
  clearQuestions,
  deleteHistoryResult,
  deleteQuestion,
  getDataMode,
  getProfileName,
  initializeFirebaseService,
  isCurrentUserAdmin,
  loadMyHistory,
  loadQuestions,
  loginAdmin,
  logoutAdmin,
  migrateLocalDataToFirebase,
  resetAdminPassword,
  saveProfileName,
  saveResult,
  updateQuestion,
} from "./firebase-service.js";

const app = document.querySelector("#app");

const STASE_LIST = [
  "BEDAH",
  "ENDOKRIN",
  "HEMATO INFEKSI",
  "FORENSIK",
  "IKM-SKN",
  "INTEGUMEN",
  "KARDIOLOGI",
  "MATA",
  "MUSKULOSKELETAL",
  "NEFROLOGI",
  "NEUROLOGI",
  "OBGYN",
  "PEDIATRI",
  "PULMO",
  "THT",
];

const PAKET_LIST = [
  "Paket 1",
  "Paket 2",
  "Paket 3",
  "Paket 4",
  "Paket 5",
  "Paket 6",
  "Paket 7",
  "Paket 8",
  "Paket 9",
  "Paket 10",
];

const USER_NAME_KEY = "ujiinUserName";
const RESULT_HISTORY_KEY = "ujiinResultHistory";
const QUIZ_DRAFT_KEY = "ujiinQuizDraft";
const AUTO_NEXT_KEY = "ujiinAutoNextEnabled";

const appData = {
  mode: "local",
  userName: "",
  questions: [],
  history: [],
  isAdmin: false,
};

const state = {
  screen: "home",
  selectedStase: null,
  selectedPaket: null,
  questions: [],
  answers: {},
  doubtfulAnswers: {},
  activeQuestion: 0,
  activeReviewQuestion: 0,
  startedAt: null,
  submittedAt: null,
  durationSeconds: 0,
  endsAt: null,
  isPaused: false,
  pausedAt: null,
  pausedTotalMs: 0,
  timerInterval: null,
  currentResultId: null,
  previewQuestions: [],
  editingQuestionId: null,
  adminPaketFilter: "Semua Paket",
  autoNextEnabled: localStorage.getItem(AUTO_NEXT_KEY) === "true",
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizeText(value) {
  return String(value ?? "").trim().replace(/\s+/g, " ");
}

function normalizeStase(value) {
  const normalized = normalizeText(value).toUpperCase();

  const aliases = {
    "IKM SKN": "IKM-SKN",
    "IKM-SKN": "IKM-SKN",
    "HEMATO-INFEKSI": "HEMATO INFEKSI",
    "HEMATO INFEKSI": "HEMATO INFEKSI",
    "CARDIOLOGI": "KARDIOLOGI",
    "KARDIO": "KARDIOLOGI",
    "KARFIOLOGI": "KARDIOLOGI",
    "OBGYN": "OBGYN",
    "OBSGYN": "OBGYN",
    "OBG": "OBGYN",
    "ANAK": "PEDIATRI",
    "PEDIATRI": "PEDIATRI",
    "PARU": "PULMO",
    "PULMO": "PULMO",
    "KULIT": "INTEGUMEN",
    "DERMATO": "INTEGUMEN",
    "SARAF": "NEUROLOGI",
    "NEURO": "NEUROLOGI",
    "BEDAH": "BEDAH",
    "ENDOKRIN": "ENDOKRIN",
    "FORENSIK": "FORENSIK",
    "MATA": "MATA",
    "MUSKULOSKELETAL": "MUSKULOSKELETAL",
    "NEFROLOGI": "NEFROLOGI",
    "THT": "THT",
  };

  return aliases[normalized] || normalized;
}

function normalizePaket(value) {
  const text = normalizeText(value);
  const match = text.match(/paket\s*(\d+)/i);

  if (!match) return text;

  return `Paket ${Number(match[1])}`;
}

function isValidStase(stase) {
  return STASE_LIST.includes(stase);
}

function isValidPaket(paket) {
  return PAKET_LIST.includes(paket);
}

function answerLetterToIndex(letter) {
  const cleaned = String(letter ?? "").trim().toUpperCase();
  return ["A", "B", "C", "D", "E"].indexOf(cleaned);
}

function answerIndexToLetter(index) {
  return ["A", "B", "C", "D", "E"][index] ?? "-";
}

function loadManualQuestions() {
  return appData.questions;
}

function getUserName() {
  return appData.userName;
}

async function saveUserName(name) {
  appData.userName = normalizeText(name);
  await saveProfileName(appData.userName);
}

function loadResultHistory() {
  return appData.history;
}

function getUserResultHistory() {
  const userName = getUserName();
  return loadResultHistory()
    .filter((item) => appData.mode === "firebase" || item.userName === userName)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

async function refreshQuestions() {
  appData.questions = await loadQuestions();
}

async function refreshHistory() {
  appData.history = await loadMyHistory();
}

function renderLoading(message = "Menyiapkan Ujiin...") {
  app.innerHTML = `
    <main class="app-shell profile-shell">
      <section class="card loading-card">
        <div class="loading-spinner" aria-hidden="true"></div>
        <h2>${escapeHtml(message)}</h2>
        <p>Mohon tunggu sebentar.</p>
      </section>
    </main>
  `;
}

function renderAppError(error) {
  app.innerHTML = `
    <main class="app-shell profile-shell">
      <section class="card profile-setup-card">
        <div class="section-kicker">Ujiin tidak dapat dimuat</div>
        <h1>Periksa konfigurasi Firebase</h1>
        <p>${escapeHtml(error?.message || "Terjadi kesalahan yang tidak diketahui.")}</p>
        <button class="primary-button" data-action="retry-app">Coba Lagi</button>
      </section>
    </main>
  `;

  document.querySelector('[data-action="retry-app"]')?.addEventListener("click", bootstrapApp);
}

function formatResultDate(value) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getManualQuestionsByStase(stase) {
  return loadManualQuestions().filter((q) => q.stase === stase);
}

function getManualQuestionsByStaseAndPaket(stase, paket) {
  return loadManualQuestions().filter((q) => q.stase === stase && q.paket === paket);
}

function getQuestionCountByStaseAndPaket(stase, paket) {
  return getManualQuestionsByStaseAndPaket(stase, paket).length;
}

function getQuestionKey(question) {
  return String(question.cloudId || question.id);
}

function findQuestionByKey(key) {
  return loadManualQuestions().find((question) => getQuestionKey(question) === String(key));
}

function resetQuizState() {
  stopTimer();
  state.questions = [];
  state.answers = {};
  state.doubtfulAnswers = {};
  state.activeQuestion = 0;
  state.activeReviewQuestion = 0;
  state.startedAt = null;
  state.submittedAt = null;
  state.durationSeconds = 0;
  state.endsAt = null;
  state.isPaused = false;
  state.pausedAt = null;
  state.pausedTotalMs = 0;
  state.currentResultId = null;
}

function clearQuizDraft() {
  localStorage.removeItem(QUIZ_DRAFT_KEY);
}

function readQuizDraft() {
  try {
    const value = JSON.parse(localStorage.getItem(QUIZ_DRAFT_KEY) || "null");
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

function writeQuizDraft() {
  if (!state.selectedStase || !state.selectedPaket || !state.questions.length || state.submittedAt) {
    return;
  }

  localStorage.setItem(
    QUIZ_DRAFT_KEY,
    JSON.stringify({
      userName: getUserName(),
      stase: state.selectedStase,
      paket: state.selectedPaket,
      questionKeys: state.questions.map(getQuestionKey),
      answers: state.answers,
      doubtfulAnswers: state.doubtfulAnswers,
      activeQuestion: state.activeQuestion,
      startedAt: state.startedAt,
      durationSeconds: state.durationSeconds,
      endsAt: state.endsAt,
      isPaused: state.isPaused,
      pausedAt: state.pausedAt,
      pausedTotalMs: state.pausedTotalMs,
      savedAt: Date.now(),
    })
  );
}

function getQuizProgressStats() {
  const answered = Object.keys(state.answers).length;
  const doubtful = Object.keys(state.doubtfulAnswers).length;
  const remaining = Math.max(0, state.questions.length - answered);

  return {
    answered,
    doubtful,
    remaining,
    total: state.questions.length,
  };
}

function getDraftForPaket(stase, paket) {
  const draft = readQuizDraft();

  if (!draft || draft.userName !== getUserName() || draft.stase !== stase || draft.paket !== paket) {
    return null;
  }

  const questions = getManualQuestionsByStaseAndPaket(stase, paket);
  const currentKeys = questions.map(getQuestionKey);
  const draftKeys = Array.isArray(draft.questionKeys) ? draft.questionKeys : [];

  if (currentKeys.length !== draftKeys.length || currentKeys.some((key, index) => key !== draftKeys[index])) {
    clearQuizDraft();
    return null;
  }

  return { ...draft, questions };
}

function resumeQuizDraft(draft) {
  state.selectedStase = draft.stase;
  state.selectedPaket = draft.paket;
  state.questions = draft.questions;
  state.answers = draft.answers || {};
  state.doubtfulAnswers = draft.doubtfulAnswers || {};
  state.activeQuestion = Math.min(Number(draft.activeQuestion) || 0, draft.questions.length - 1);
  state.activeReviewQuestion = 0;
  state.startedAt = Number(draft.startedAt) || Date.now();
  state.durationSeconds = Number(draft.durationSeconds) || draft.questions.length * 60;
  state.endsAt = Number(draft.endsAt) || state.startedAt + state.durationSeconds * 1000;
  state.submittedAt = null;
  state.isPaused = Boolean(draft.isPaused);
  state.pausedAt = draft.pausedAt ? Number(draft.pausedAt) : null;
  state.pausedTotalMs = Number(draft.pausedTotalMs) || 0;
  state.currentResultId = null;
  state.screen = "quiz";

  renderQuiz();
  startTimer();
}

function getSection(block, startLabel, endLabels = []) {
  const startPattern = new RegExp(`^\\s*${startLabel}\\s*:`, "im");
  const startMatch = block.match(startPattern);

  if (!startMatch || startMatch.index === undefined) return "";

  const startIndex = startMatch.index + startMatch[0].length;
  const rest = block.slice(startIndex);

  let endIndex = rest.length;

  for (const label of endLabels) {
    const endPattern = new RegExp(`\\n\\s*${label}\\s*:`, "i");
    const endMatch = rest.match(endPattern);

    if (endMatch && endMatch.index !== undefined && endMatch.index < endIndex) {
      endIndex = endMatch.index;
    }
  }

  return rest.slice(0, endIndex).trim();
}

function getInlineValue(block, label) {
  const pattern = new RegExp(`^\\s*${label}\\s*:\\s*(.+)\\s*$`, "im");
  const match = block.match(pattern);
  return match ? match[1].trim() : "";
}

function parseOptions(optionsText) {
  const options = {};

  const pattern = /(^|\n)\s*([A-E])[\.\)]\s*([\s\S]*?)(?=(\n\s*[A-E][\.\)]\s*)|$)/gi;
  let match;

  while ((match = pattern.exec(optionsText)) !== null) {
    const letter = match[2].toUpperCase();
    const value = match[3].trim().replace(/\n+/g, " ");
    options[letter] = value;
  }

  return ["A", "B", "C", "D", "E"].map((letter) => options[letter] || "");
}

function parseManualQuestionText(rawText) {
  const text = String(rawText ?? "").trim();

  if (!text) {
    return {
      questions: [],
      errors: ["Textarea masih kosong. Tempel format soal terlebih dahulu."],
    };
  }

  const blocks = text
    .split(/\n\s*---\s*\n/g)
    .map((block) => block.trim())
    .filter(Boolean);

  const questions = [];
  const errors = [];

  blocks.forEach((block, index) => {
    const number = index + 1;

    const rawStase = getInlineValue(block, "STASE");
    const rawSubmateri = getInlineValue(block, "SUB MATERI");
    const rawPaket = getInlineValue(block, "PAKET SOAL");
    const rawKey = getInlineValue(block, "KUNCI JAWABAN");

    const stase = normalizeStase(rawStase);
    const submateri = normalizeText(rawSubmateri);
    const paket = normalizePaket(rawPaket);

    const imageUrl = normalizeText(
      getInlineValue(block, "GAMBAR") || getSection(block, "GAMBAR", ["OPSI JAWABAN", "KUNCI JAWABAN", "PEMBAHASAN"])
    );
    const question = getSection(block, "SOAL", ["GAMBAR", "OPSI JAWABAN", "KUNCI JAWABAN", "PEMBAHASAN"]);
    const optionsText = getSection(block, "OPSI JAWABAN", ["KUNCI JAWABAN", "PEMBAHASAN"]);
    const explanation = getSection(block, "PEMBAHASAN", []);

    const options = parseOptions(optionsText);
    const answer = answerLetterToIndex(rawKey);

    if (!rawStase) {
      errors.push(`Soal ${number}: STASE belum diisi.`);
    } else if (!isValidStase(stase)) {
      errors.push(
        `Soal ${number}: STASE "${rawStase}" tidak valid. Gunakan salah satu: ${STASE_LIST.join(", ")}.`
      );
    }

    if (!submateri) {
      errors.push(`Soal ${number}: SUB MATERI belum diisi.`);
    }

    if (!rawPaket) {
      errors.push(`Soal ${number}: PAKET SOAL belum diisi.`);
    } else if (!isValidPaket(paket)) {
      errors.push(`Soal ${number}: Paket soal harus antara Paket 1 sampai Paket 10.`);
    }

    if (!question) {
      errors.push(`Soal ${number}: bagian SOAL belum diisi.`);
    }

    if (options.some((option) => !option)) {
      errors.push(`Soal ${number}: OPSI JAWABAN harus lengkap dari A sampai E.`);
    }

    if (answer < 0) {
      errors.push(`Soal ${number}: KUNCI JAWABAN harus A, B, C, D, atau E.`);
    }

    if (!explanation) {
      errors.push(`Soal ${number}: PEMBAHASAN belum diisi.`);
    }

    questions.push({
      id: Date.now() + index,
      stase,
      paket,
      submateri,
      question,
      imageUrl,
      options,
      answer,
      explanation,
      category: submateri || "Tanpa submateri",
      difficulty: "Campuran",
      page: null,
    });
  });

  if (errors.length) {
    return { questions: [], errors };
  }

  return { questions, errors: [] };
}

function getSampleManualInput() {
  return `STASE: OBGYN
SUB MATERI: Abortus
PAKET SOAL: Paket 1

SOAL:
Seorang perempuan 28 tahun G2P1A0 datang ke IGD dengan keluhan perdarahan dari jalan lahir sejak 6 jam. Pasien juga mengeluh nyeri perut bawah. Pemeriksaan inspekulo menunjukkan ostium uteri terbuka dan jaringan konsepsi belum keluar. Diagnosis yang paling mungkin adalah?

GAMBAR:

OPSI JAWABAN:
A. Abortus imminens
B. Abortus insipiens
C. Abortus inkompletus
D. Kehamilan ektopik terganggu
E. Mola hidatidosa

KUNCI JAWABAN: B

PEMBAHASAN:
Abortus insipiens ditandai dengan perdarahan pervaginam, nyeri perut bawah, dan ostium uteri terbuka, tetapi hasil konsepsi belum keluar.

---

STASE: OBGYN
SUB MATERI: Preeklampsia
PAKET SOAL: Paket 1

SOAL:
Seorang perempuan 32 tahun G1P0A0 usia kehamilan 34 minggu datang dengan nyeri kepala hebat, pandangan kabur, dan nyeri ulu hati. Tekanan darah 170/110 mmHg dan protein urin +3. Diagnosis yang paling mungkin adalah?

OPSI JAWABAN:
A. Hipertensi kronik
B. Hipertensi gestasional
C. Preeklampsia tanpa tanda berat
D. Preeklampsia dengan tanda berat
E. Eklampsia

KUNCI JAWABAN: D

PEMBAHASAN:
Tekanan darah sistolik ≥160 mmHg atau diastolik ≥110 mmHg disertai gejala neurologis/nyeri epigastrium dan proteinuria menunjukkan preeklampsia dengan tanda berat.`;
}

function renderProfileSetup() {
  app.innerHTML = `
    <main class="app-shell profile-shell">
      <section class="card profile-setup-card">
        <div class="section-kicker">Selamat datang di Ujiin</div>
        <h1>Siapa nama kamu?</h1>
        <p>Nama ini dipakai untuk menyimpan riwayat tryout di browser ini.</p>

        <form id="profile-form" class="profile-form">
          <label for="user-name">Nama</label>
          <input id="user-name" name="userName" type="text" maxlength="80" autocomplete="name" placeholder="Contoh: Habib" required autofocus>
          <button class="primary-button" type="submit">Simpan dan Mulai</button>
        </form>
      </section>
    </main>
  `;

  document.querySelector("#profile-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = normalizeText(new FormData(event.currentTarget).get("userName"));

    if (!name) return;

    try {
      renderLoading("Menyimpan profil...");
      await saveUserName(name);
      await refreshHistory();
      renderHome();
    } catch (error) {
      renderAppError(error);
    }
  });
}

function renderHistory(history) {
  if (!history.length) {
    return `<p class="empty-state">Belum ada riwayat tryout.</p>`;
  }

  return `
    <div class="history-list">
      ${history.map((item) => {
        const weakest = Array.isArray(item.weakest) ? item.weakest[0] : item.weakest;
        const weakestText = weakest
          ? `${escapeHtml(weakest.submateri || "-")} (${Number(weakest.accuracy) || 0}%)`
          : "Tidak ada";

        return `
          <article class="history-card">
            <div class="history-heading">
              <div>
                <strong>${escapeHtml(item.stase || "-")} • ${escapeHtml(item.paket || "-")}</strong>
                <time>${escapeHtml(formatResultDate(item.date))}</time>
              </div>
              <div class="history-card-actions">
                <span class="score-badge">${Number(item.score) || 0}</span>
                <button
                  class="danger-button compact-danger"
                  data-action="delete-history-item"
                  data-history-id="${escapeHtml(String(item.cloudId || item.id || ""))}"
                  data-history-label="${escapeHtml(`${item.stase || "-"} ${item.paket || "-"}`)}"
                >
                  Hapus
                </button>
              </div>
            </div>
            <div class="history-stats">
              <span>Benar <b>${Number(item.correct) || 0}</b></span>
              <span>Salah <b>${Number(item.wrong) || 0}</b></span>
              <span>Kosong <b>${Number(item.empty) || 0}</b></span>
              <span>Total <b>${Number(item.total) || 0}</b></span>
            </div>
            <p>Submateri terlemah: <b>${weakestText}</b></p>
          </article>
        `;
      }).join("")}
    </div>
  `;
}

function getHistoryKey(item) {
  return String(item?.cloudId || item?.id || "");
}

function findHistoryByKey(key) {
  return getUserResultHistory().find((item) => getHistoryKey(item) === String(key));
}

function getLatestPackageScores(stase, history) {
  const scores = {};

  history
    .filter((item) => item.stase === stase && item.paket)
    .forEach((item) => {
      const current = scores[item.paket];
      const itemTime = new Date(item.date).getTime() || 0;
      const currentTime = current ? new Date(current.date).getTime() || 0 : -1;

      if (!current || itemTime > currentTime) {
        scores[item.paket] = item;
      }
    });

  return scores;
}

function renderStasePackageRecap(stase, history) {
  const scores = getLatestPackageScores(stase, history);
  const scoredPakets = PAKET_LIST.filter((paket) => scores[paket]);

  if (!scoredPakets.length) {
    return `<div class="stase-score-recap is-empty">Belum ada nilai</div>`;
  }

  return `
    <div class="stase-score-recap" aria-label="Rekap nilai ${escapeHtml(stase)}">
      ${scoredPakets.map((paket) => `
        <span>${escapeHtml(paket.replace("Paket ", "P"))}: <b>${Number(scores[paket].score) || 0}</b></span>
      `).join("")}
    </div>
  `;
}

function getStaseHistory(stase) {
  return getUserResultHistory().filter((item) => item.stase === stase && item.paket);
}

function renderStaseResultRecap(stase) {
  const latestScores = getLatestPackageScores(stase, getStaseHistory(stase));
  const hasAnyScore = PAKET_LIST.some((paket) => latestScores[paket]);

  if (!hasAnyScore) {
    return `
      <section class="card">
        <div class="section-kicker">Rekapan Hasil</div>
        <h2>Grafik Progres ${escapeHtml(stase)}</h2>
        <p class="empty-state">Belum ada hasil tryout untuk stase ini. Setelah submit paket, nilainya akan muncul di sini.</p>
      </section>
    `;
  }

  return `
    <section class="card">
      <div class="section-kicker">Rekapan Hasil</div>
      <h2>Grafik Progres ${escapeHtml(stase)}</h2>
      <p>Rekap ini memakai hasil terbaru dari setiap paket.</p>

      <div class="score-chart">
        ${PAKET_LIST.map((paket) => {
          const item = latestScores[paket];
          const score = Math.max(0, Math.min(100, Number(item?.score) || 0));

          return `
            <div class="score-chart-row ${item ? "" : "is-empty"}">
              <span class="score-chart-label">${escapeHtml(paket.replace("Paket ", "Paket "))}</span>
              <div class="score-chart-track" aria-label="${escapeHtml(paket)} nilai ${score}">
                <i style="width: ${score}%"></i>
              </div>
              <b>${item ? score : "-"}</b>
            </div>
          `;
        }).join("")}
      </div>

      <div class="table-wrap recap-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Paket</th>
              <th>Nilai</th>
              <th>Benar</th>
              <th>Salah</th>
              <th>Kosong</th>
              <th>Total</th>
              <th>Tanggal</th>
            </tr>
          </thead>
          <tbody>
            ${PAKET_LIST.map((paket) => {
              const item = latestScores[paket];

              return `
                <tr>
                  <td>${escapeHtml(paket)}</td>
                  <td><b>${item ? Number(item.score) || 0 : "-"}</b></td>
                  <td>${item ? Number(item.correct) || 0 : "-"}</td>
                  <td>${item ? Number(item.wrong) || 0 : "-"}</td>
                  <td>${item ? Number(item.empty) || 0 : "-"}</td>
                  <td>${item ? Number(item.total) || 0 : "-"}</td>
                  <td>${item ? escapeHtml(formatResultDate(item.date)) : "-"}</td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function renderHome() {
  const userName = getUserName();

  if (!userName) {
    renderProfileSetup();
    return;
  }

  const allQuestions = loadManualQuestions();
  const totalQuestions = allQuestions.length;
  const history = getUserResultHistory();

  app.innerHTML = `
    <main class="app-shell">
      <section class="hero-card">
        <div class="profile-row">
          <div>
            <div class="section-kicker">Ujiin MVP</div>
            <h1>Halo, ${escapeHtml(userName)}</h1>
          </div>
          <button class="ghost-button" data-action="change-name">Ganti Nama</button>
        </div>
        <p>
          Pilih stase dan paket soal, lalu lihat hasil serta analisis submateri setelah tryout.
        </p>

        <div class="hero-actions">
          <button class="primary-button" data-action="open-admin">
            Masuk Admin Panel
          </button>
          <button class="secondary-button" data-action="scroll-stase">
            Mulai Tryout Manual
          </button>
        </div>

        <div class="mini-info">
          <span>Total soal manual tersimpan: <b>${totalQuestions}</b></span>
          <span>
            ${appData.mode === "firebase" ? "Data tersinkron untuk semua pengguna." : "Mode lokal: Firebase belum dikonfigurasi."}
          </span>
        </div>
      </section>

      <section class="card" id="stase-section">
        <div class="section-kicker">Tryout Manual UKMPPD</div>
        <h2>Pilih Stase</h2>
        <p>Pilih stase terlebih dahulu. Setelah itu kamu akan memilih Paket 1 sampai Paket 10.</p>

        <div class="stase-grid">
          ${STASE_LIST.map((stase) => {
            const count = getManualQuestionsByStase(stase).length;
            return `
              <button class="stase-card" data-stase="${escapeHtml(stase)}">
                <span>${escapeHtml(stase)}</span>
                <small>${count} soal</small>
              </button>
            `;
          }).join("")}
        </div>
      </section>

      <section class="card">
        <div class="history-title-row">
          <div>
            <div class="section-kicker">Hasil Tersimpan</div>
            <h2>Riwayat Tryout Saya</h2>
          </div>
          <button class="danger-button" data-action="clear-history" ${history.length ? "" : "disabled"}>
            Hapus Riwayat Saya
          </button>
        </div>
        ${renderHistory(history)}
      </section>
    </main>
  `;

  document.querySelector('[data-action="open-admin"]')?.addEventListener("click", () => {
    state.screen = "admin";
    if (appData.isAdmin) {
      renderAdmin();
    } else {
      renderAdminLogin();
    }
  });

  document.querySelector('[data-action="scroll-stase"]')?.addEventListener("click", () => {
    document.querySelector("#stase-section")?.scrollIntoView({ behavior: "smooth" });
  });

  document.querySelector('[data-action="change-name"]')?.addEventListener("click", async () => {
    const nextName = normalizeText(prompt("Masukkan nama baru:", userName));

    if (!nextName || nextName === userName) return;

    try {
      await saveUserName(nextName);
      renderHome();
    } catch (error) {
      alert(`Nama gagal disimpan: ${error.message}`);
    }
  });

  document.querySelector('[data-action="clear-history"]')?.addEventListener("click", async () => {
    if (!confirm(`Hapus semua riwayat tryout milik ${userName}?`)) return;

    try {
      renderLoading("Menghapus riwayat...");
      await clearMyHistory();
      await refreshHistory();
      renderHome();
    } catch (error) {
      renderAppError(error);
    }
  });

  document.querySelectorAll('[data-action="delete-history-item"]').forEach((button) => {
    button.addEventListener("click", async (event) => {
      event.stopPropagation();
      const historyItem = findHistoryByKey(button.dataset.historyId);

      if (!historyItem) {
        alert("Riwayat yang dipilih tidak ditemukan. Coba muat ulang halaman.");
        return;
      }

      if (!confirm(`Hapus riwayat ${button.dataset.historyLabel}? Riwayat lain tetap aman.`)) return;

      try {
        renderLoading("Menghapus riwayat terpilih...");
        await deleteHistoryResult(historyItem);
        await refreshHistory();
        renderHome();
      } catch (error) {
        renderHome();
        alert(`Riwayat gagal dihapus: ${error.message}`);
      }
    });
  });

  document.querySelectorAll(".stase-card").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedStase = button.dataset.stase;
      state.screen = "paket";
      renderPaketSelection();
    });
  });
}

function buildBankSummary(questions) {
  const summary = {};

  questions.forEach((q) => {
    if (!summary[q.stase]) summary[q.stase] = {};
    if (!summary[q.stase][q.paket]) summary[q.stase][q.paket] = {};
    if (!summary[q.stase][q.paket][q.submateri]) summary[q.stase][q.paket][q.submateri] = 0;

    summary[q.stase][q.paket][q.submateri] += 1;
  });

  return summary;
}

function renderBankSummary(questions) {
  if (!questions.length) {
    return `<p class="empty-state">Belum ada soal manual yang tersimpan.</p>`;
  }

  const summary = buildBankSummary(questions);

  return `
    <div class="bank-summary">
      ${STASE_LIST.filter((stase) => summary[stase]).map((stase) => {
        return `
          <div class="summary-block">
            <h3>${escapeHtml(stase)}</h3>
            ${PAKET_LIST.filter((paket) => summary[stase][paket]).map((paket) => {
              const submateriEntries = Object.entries(summary[stase][paket]);
              const total = submateriEntries.reduce((sum, [, count]) => sum + count, 0);

              return `
                <div class="summary-paket">
                  <strong>${escapeHtml(paket)}: ${total} soal</strong>
                  <ul>
                    ${submateriEntries.map(([submateri, count]) => `
                      <li>${escapeHtml(submateri)}: ${count} soal</li>
                    `).join("")}
                  </ul>
                </div>
              `;
            }).join("")}
          </div>
        `;
      }).join("")}
    </div>
  `;
}

function normalizeExplanationText(value) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[•–—]/g, "-")
    .replace(/[ \t]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .trim();
}

function structureFlattenedExplanation(value) {
  const headings = [
    "Jawaban yang benar adalah",
    "Kasus ini mengarah",
    "Alasan diagnosis",
    "Mengapa pilihan lain salah",
    "Tatalaksana awal",
    "Poin jebakan",
  ];

  let text = normalizeExplanationText(value);

  headings.forEach((heading) => {
    text = text.replace(new RegExp(`\\s+(${heading})`, "gi"), "\n\n$1");
  });

  return text
    .replace(/\s+(\d+\.\s+)/g, "\n$1")
    .replace(/\s+(-\s+)/g, "\n$1")
    .replace(/\s+([A-E]\.\s+)/g, "\n$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function renderExplanationBlocks(explanation) {
  const text = structureFlattenedExplanation(explanation);

  if (!text) {
    return `<p class="empty-state">Belum ada pembahasan.</p>`;
  }

  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const html = [];
  let listItems = [];
  let orderedItems = [];

  const flushList = () => {
    if (orderedItems.length) {
      html.push(`<ol class="explanation-list numbered">${orderedItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol>`);
      orderedItems = [];
    }

    if (listItems.length) {
      html.push(`<ul class="explanation-list">${listItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`);
      listItems = [];
    }
  };

  lines.forEach((line) => {
    const numbered = line.match(/^\d+\.\s*(.+)$/);
    const bullet = line.match(/^-\s*(.+)$/);
    const option = line.match(/^([A-E])\.\s*(.+)$/);
    const heading = line.match(/^(.{1,80}):$/);

    if (numbered) {
      if (listItems.length) flushList();
      orderedItems.push(numbered[1]);
      return;
    }

    if (bullet || option) {
      if (orderedItems.length) flushList();
      listItems.push(option ? `${option[1]}. ${option[2]}` : bullet[1]);
      return;
    }

    flushList();

    if (heading) {
      html.push(`<h4>${escapeHtml(heading[1])}</h4>`);
      return;
    }

    html.push(`<p>${escapeHtml(line)}</p>`);
  });

  flushList();

  return `<div class="formatted-explanation">${html.join("")}</div>`;
}

function renderPreviewQuestions(questions) {
  if (!questions.length) {
    return `<p class="empty-state">Belum ada preview. Klik “Preview Parsing” terlebih dahulu.</p>`;
  }

  return `
    <div class="preview-list">
      ${questions.map((q, index) => `
        <article class="preview-card">
          <div class="preview-meta">
            <span>${escapeHtml(q.stase)}</span>
            <span>${escapeHtml(q.paket)}</span>
            <span>${escapeHtml(q.submateri)}</span>
          </div>
          <h3>Soal ${index + 1}</h3>
          <p>${escapeHtml(q.question)}</p>
          ${renderQuestionImage(q)}
          <ol type="A">
            ${q.options.map((option) => `<li>${escapeHtml(option)}</li>`).join("")}
          </ol>
          <p><b>Kunci:</b> ${answerIndexToLetter(q.answer)}</p>
          <div class="preview-explanation">
            <b>Pembahasan:</b>
            ${renderExplanationBlocks(q.explanation)}
          </div>
        </article>
      `).join("")}
    </div>
  `;
}

function renderSelectOptions(values, selectedValue) {
  return values.map((value) => `
    <option value="${escapeHtml(value)}" ${value === selectedValue ? "selected" : ""}>
      ${escapeHtml(value)}
    </option>
  `).join("");
}

function renderQuestionImage(question) {
  const imageUrl = String(question?.imageUrl || "").trim();

  if (!imageUrl) return "";

  return `
    <figure class="question-image-wrap">
      <img src="${escapeHtml(imageUrl)}" alt="Gambar pendukung soal" loading="lazy">
    </figure>
  `;
}

function renderQuestionImagePreview(question) {
  const image = renderQuestionImage(question);

  if (!image) return `<p class="image-help">Belum ada gambar untuk soal ini.</p>`;

  return `
    <div class="image-preview">
      ${image}
    </div>
  `;
}

function renderQuestionEditor(question) {
  if (!question) {
    return `<p class="empty-state">Pilih tombol Edit pada salah satu soal untuk mulai revisi.</p>`;
  }

  return `
    <form id="question-edit-form" class="question-edit-form">
      <input type="hidden" name="questionKey" value="${escapeHtml(getQuestionKey(question))}">

      <div class="edit-grid">
        <label>
          Stase
          <select name="stase" required>
            ${renderSelectOptions(STASE_LIST, question.stase)}
          </select>
        </label>
        <label>
          Paket
          <select name="paket" required>
            ${renderSelectOptions(PAKET_LIST, question.paket)}
          </select>
        </label>
        <label>
          Submateri
          <input name="submateri" value="${escapeHtml(question.submateri || question.category || "")}" required>
        </label>
        <label>
          Kunci Jawaban
          <select name="answer" required>
            ${["A", "B", "C", "D", "E"].map((letter, index) => `
              <option value="${index}" ${Number(question.answer) === index ? "selected" : ""}>${letter}</option>
            `).join("")}
          </select>
        </label>
      </div>

      <label>
        Soal
        <textarea name="question" rows="5" required>${escapeHtml(question.question)}</textarea>
      </label>

      <label>
        Gambar Soal Opsional
        <input name="imageUrl" type="text" value="${escapeHtml(question.imageUrl || "")}" placeholder="Tempel URL gambar atau upload file kecil di bawah">
      </label>
      <label>
        Upload Gambar Soal Opsional
        <input name="imageFile" type="file" accept="image/*">
        <span class="field-help">Upload akan disimpan sebagai data gambar di soal. Pakai gambar kecil agar sinkronisasi tetap ringan.</span>
      </label>
      ${renderQuestionImagePreview(question)}

      <div class="option-edit-grid">
        ${["A", "B", "C", "D", "E"].map((letter, index) => `
          <label>
            Opsi ${letter}
            <input name="option${index}" value="${escapeHtml(question.options?.[index] || "")}" required>
          </label>
        `).join("")}
      </div>

      <label>
        Pembahasan
        <textarea name="explanation" rows="5" required>${escapeHtml(question.explanation)}</textarea>
      </label>

      <div class="admin-actions">
        <button class="primary-button" type="submit">Simpan Revisi Soal</button>
        <button class="ghost-button" type="button" data-action="cancel-edit">Batal Edit</button>
      </div>
    </form>
  `;
}

function renderSavedQuestions(questions) {
  if (!questions.length) {
    return `<p class="empty-state">Belum ada soal manual yang tersimpan.</p>`;
  }

  return `
    <div class="saved-question-list">
      ${questions.map((question, index) => `
        <article class="saved-question-card ${state.editingQuestionId === getQuestionKey(question) ? "is-editing" : ""}">
          <div class="preview-meta">
            <span>${escapeHtml(question.stase || "-")}</span>
            <span>${escapeHtml(question.paket || "-")}</span>
            <span>${escapeHtml(question.submateri || question.category || "-")}</span>
          </div>
          <h3>Soal ${index + 1}</h3>
          <p>${escapeHtml(question.question)}</p>
          ${renderQuestionImage(question)}
          <p><b>Kunci:</b> ${answerIndexToLetter(question.answer)}</p>
          <div class="saved-question-actions">
            <button class="secondary-button" data-action="edit-question" data-question-id="${escapeHtml(getQuestionKey(question))}">
              Edit
            </button>
            <button class="danger-button" data-action="delete-question" data-question-id="${escapeHtml(getQuestionKey(question))}">
              Hapus
            </button>
          </div>
        </article>
      `).join("")}
    </div>
  `;
}

function buildQuestionUpdateFromForm(form) {
  const formData = new FormData(form);
  const stase = normalizeStase(formData.get("stase"));
  const paket = normalizePaket(formData.get("paket"));
  const submateri = normalizeText(formData.get("submateri"));
  const question = String(formData.get("question") || "").trim();
  const imageUrl = String(formData.get("imageUrl") || "").trim();
  const options = [0, 1, 2, 3, 4].map((index) => String(formData.get(`option${index}`) || "").trim());
  const answer = Number(formData.get("answer"));
  const explanation = String(formData.get("explanation") || "").trim();
  const errors = [];

  if (!isValidStase(stase)) errors.push("Stase tidak valid.");
  if (!isValidPaket(paket)) errors.push("Paket tidak valid.");
  if (!submateri) errors.push("Submateri belum diisi.");
  if (!question) errors.push("Soal belum diisi.");
  if (options.some((option) => !option)) errors.push("Opsi A sampai E harus lengkap.");
  if (!Number.isInteger(answer) || answer < 0 || answer > 4) errors.push("Kunci jawaban tidak valid.");
  if (!explanation) errors.push("Pembahasan belum diisi.");

  return {
    key: String(formData.get("questionKey") || ""),
    errors,
    updates: {
      stase,
      paket,
      submateri,
      category: submateri,
      question,
      imageUrl,
      options,
      answer,
      explanation,
    },
  };
}

function bindQuestionImageUpload() {
  const form = document.querySelector("#question-edit-form");
  const fileInput = form?.querySelector('input[name="imageFile"]');
  const urlInput = form?.querySelector('input[name="imageUrl"]');

  if (!fileInput || !urlInput) return;

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (!file) return;

    if (file.size > 700 * 1024) {
      alert("Gambar terlalu besar. Pilih gambar di bawah 700 KB agar aman disimpan.");
      fileInput.value = "";
      return;
    }

    const reader = new FileReader();
    reader.addEventListener("load", () => {
      urlInput.value = String(reader.result || "");
    });
    reader.readAsDataURL(file);
  });
}

function renderAdminLogin(message = "", messageType = "error") {
  app.innerHTML = `
    <main class="app-shell profile-shell">
      <section class="card profile-setup-card">
        <button class="ghost-button" data-action="back-home">Kembali ke Home</button>
        <div class="section-kicker admin-login-kicker">Akses Admin</div>
        <h1>Login Admin</h1>
        <p>Hanya akun admin yang dapat menambah atau menghapus soal.</p>
        ${message ? `<div class="${messageType === "success" ? "success-box" : "error-box"}">${escapeHtml(message)}</div>` : ""}

        <form id="admin-login-form" class="profile-form">
          <label for="admin-email">Email admin</label>
          <input id="admin-email" name="email" type="email" autocomplete="username" value="wassyu.17@gmail.com" required>
          <label for="admin-password">Password</label>
          <input id="admin-password" name="password" type="password" autocomplete="current-password" required>
          <button class="primary-button" type="submit">Login Admin</button>
          <button class="ghost-button" data-action="reset-admin-password" type="button">
            Kirim Email Atur Ulang Password
          </button>
        </form>
      </section>
    </main>
  `;

  document.querySelector('[data-action="back-home"]')?.addEventListener("click", () => {
    state.screen = "home";
    renderHome();
  });

  document.querySelector("#admin-login-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    try {
      renderLoading("Memeriksa akun admin...");
      await loginAdmin(formData.get("email"), formData.get("password"));
      appData.isAdmin = await isCurrentUserAdmin();
      appData.userName = await getProfileName();
      await refreshHistory();
      renderAdmin();
    } catch (error) {
      renderAdminLogin(error.message);
    }
  });

  document.querySelector('[data-action="reset-admin-password"]')?.addEventListener("click", async () => {
    const email = document.querySelector("#admin-email")?.value.trim();
    if (!email) {
      renderAdminLogin("Masukkan email admin terlebih dahulu.");
      return;
    }

    try {
      renderLoading("Mengirim email atur ulang password...");
      await resetAdminPassword(email);
      renderAdminLogin(
        `Email atur ulang password sudah dikirim ke ${email}. Periksa Kotak Masuk atau folder Spam.`,
        "success"
      );
    } catch (error) {
      renderAdminLogin(error.message);
    }
  });
}

function renderAdmin() {
  if (!appData.isAdmin) {
    renderAdminLogin();
    return;
  }

  const manualQuestions = loadManualQuestions();
  const savedQuestionFilterOptions = ["Semua Paket", ...PAKET_LIST];
  const filteredSavedQuestions =
    state.adminPaketFilter === "Semua Paket"
      ? manualQuestions
      : manualQuestions.filter((question) => question.paket === state.adminPaketFilter);
  const editingQuestion = state.editingQuestionId ? findQuestionByKey(state.editingQuestionId) : null;

  app.innerHTML = `
    <main class="app-shell">
      <section class="card">
        <div class="section-kicker">Admin Panel</div>
        <h1>Input Bank Soal Manual</h1>
        <p>
          Tempel satu atau banyak soal sekaligus. Pisahkan antar soal dengan tanda <code>---</code>.
        </p>

        <div class="admin-toolbar">
          <button class="secondary-button" data-action="fill-sample">
            Isi Contoh Format
          </button>
          <button class="danger-button" data-action="clear-bank">
            Hapus Semua Soal Manual
          </button>
          <button class="ghost-button" data-action="back-home">
            Kembali ke Home
          </button>
          ${appData.mode === "firebase" ? `
            <button class="ghost-button" data-action="migrate-local">
              Impor Data Lokal Lama
            </button>
            <button class="ghost-button" data-action="logout-admin">
              Logout Admin
            </button>
          ` : ""}
        </div>

        <label class="big-input-label">
          Tempel Soal Manual
          <textarea id="manual-bulk-input" class="big-textarea" placeholder="Tempel format soal di sini..."></textarea>
        </label>

        <div class="admin-actions">
          <button class="secondary-button" data-action="preview-parse">
            Preview Parsing
          </button>
          <button class="primary-button" data-action="save-bank">
            Simpan ke Bank Soal
          </button>
        </div>
      </section>

      <section class="card">
        <div class="section-kicker">Preview</div>
        <h2>Hasil Parsing</h2>
        <div id="preview-container">
          ${renderPreviewQuestions(state.previewQuestions)}
        </div>
      </section>

      <section class="card">
        <div class="section-kicker">Bank Soal</div>
        <h2>Ringkasan Soal Manual</h2>
        <p>Total soal tersimpan: <b>${manualQuestions.length}</b></p>
        ${renderBankSummary(manualQuestions)}
      </section>

      <section class="card">
        <div class="section-kicker">Revisi Soal</div>
        <h2>Edit Soal Per Nomor</h2>
        <p>Pilih satu soal dari daftar, ubah detailnya, lalu simpan. Soal lain tidak ikut berubah.</p>
        <div id="question-editor">
          ${renderQuestionEditor(editingQuestion)}
        </div>
      </section>

      <section class="card">
        <div class="section-kicker">Daftar Soal</div>
        <h2>Soal Tersimpan</h2>
        <label class="admin-filter-label">
          Filter paket untuk edit
          <select id="saved-question-paket-filter">
            ${renderSelectOptions(savedQuestionFilterOptions, state.adminPaketFilter)}
          </select>
        </label>
        <p>Menampilkan <b>${filteredSavedQuestions.length}</b> dari <b>${manualQuestions.length}</b> soal.</p>
        ${renderSavedQuestions(filteredSavedQuestions)}
      </section>
    </main>
  `;

  const textarea = document.querySelector("#manual-bulk-input");

  document.querySelector('[data-action="back-home"]')?.addEventListener("click", () => {
    state.previewQuestions = [];
    state.screen = "home";
    renderHome();
  });

  document.querySelector('[data-action="fill-sample"]')?.addEventListener("click", () => {
    textarea.value = getSampleManualInput();
  });

  document.querySelector('[data-action="preview-parse"]')?.addEventListener("click", () => {
    const result = parseManualQuestionText(textarea.value);

    if (result.errors.length) {
      state.previewQuestions = [];
      document.querySelector("#preview-container").innerHTML = `
        <div class="error-box">
          <h3>Parsing gagal</h3>
          <ul>
            ${result.errors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}
          </ul>
        </div>
      `;
      return;
    }

    state.previewQuestions = result.questions;
    document.querySelector("#preview-container").innerHTML = renderPreviewQuestions(state.previewQuestions);
  });

  document.querySelector('[data-action="save-bank"]')?.addEventListener("click", async () => {
    const result = parseManualQuestionText(textarea.value);

    if (result.errors.length) {
      alert(`Gagal menyimpan:\n\n${result.errors.join("\n")}`);
      return;
    }

    try {
      await addQuestions(result.questions);
      await refreshQuestions();
      state.previewQuestions = result.questions;
      state.editingQuestionId = null;
      alert(`${result.questions.length} soal berhasil disimpan ke bank soal.`);
      renderAdmin();
    } catch (error) {
      alert(`Gagal menyimpan soal: ${error.message}`);
    }
  });

  document.querySelector('[data-action="clear-bank"]')?.addEventListener("click", async () => {
    const ok = confirm("Yakin ingin menghapus semua soal manual? Tindakan ini tidak bisa dibatalkan.");

    if (!ok) return;

    try {
      await clearQuestions();
      await refreshQuestions();
      state.previewQuestions = [];
      state.editingQuestionId = null;
      alert("Semua soal manual berhasil dihapus.");
      renderAdmin();
    } catch (error) {
      alert(`Gagal menghapus soal: ${error.message}`);
    }
  });

  document.querySelector('[data-action="migrate-local"]')?.addEventListener("click", async () => {
    if (!confirm("Impor bank soal dan riwayat lama dari browser ini ke Firebase?")) return;

    try {
      renderLoading("Mengimpor data lokal...");
      const migrated = await migrateLocalDataToFirebase();
      await Promise.all([refreshQuestions(), refreshHistory()]);
      alert(`${migrated.questions} soal dan ${migrated.results} hasil berhasil diimpor.`);
      renderAdmin();
    } catch (error) {
      renderAdmin();
      alert(`Impor gagal: ${error.message}`);
    }
  });

  document.querySelectorAll('[data-action="edit-question"]').forEach((button) => {
    button.addEventListener("click", () => {
      state.editingQuestionId = button.dataset.questionId;
      renderAdmin();
      document.querySelector("#question-editor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  document.querySelector("#saved-question-paket-filter")?.addEventListener("change", (event) => {
    state.adminPaketFilter = event.currentTarget.value;
    state.editingQuestionId = null;
    renderAdmin();
  });

  document.querySelectorAll('[data-action="delete-question"]').forEach((button) => {
    button.addEventListener("click", async () => {
      const question = findQuestionByKey(button.dataset.questionId);
      if (!question) return;

      if (!confirm("Hapus soal ini saja? Soal lain tetap aman.")) return;

      try {
        await deleteQuestion(question);
        await refreshQuestions();
        if (state.editingQuestionId === getQuestionKey(question)) {
          state.editingQuestionId = null;
        }
        alert("Soal berhasil dihapus.");
        renderAdmin();
      } catch (error) {
        alert(`Gagal menghapus soal: ${error.message}`);
      }
    });
  });

  document.querySelector('[data-action="cancel-edit"]')?.addEventListener("click", () => {
    state.editingQuestionId = null;
    renderAdmin();
  });

  document.querySelector("#question-edit-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const parsed = buildQuestionUpdateFromForm(event.currentTarget);
    const question = findQuestionByKey(parsed.key);

    if (!question) {
      alert("Soal yang diedit tidak ditemukan.");
      state.editingQuestionId = null;
      renderAdmin();
      return;
    }

    if (parsed.errors.length) {
      alert(`Revisi belum bisa disimpan:\n\n${parsed.errors.join("\n")}`);
      return;
    }

    try {
      await updateQuestion(question, parsed.updates);
      await refreshQuestions();
      state.editingQuestionId = null;
      alert("Revisi soal berhasil disimpan.");
      renderAdmin();
    } catch (error) {
      alert(`Gagal menyimpan revisi: ${error.message}`);
    }
  });

  bindQuestionImageUpload();

  document.querySelector('[data-action="logout-admin"]')?.addEventListener("click", async () => {
    await logoutAdmin();
    appData.isAdmin = false;
    appData.userName = await getProfileName();
    await refreshHistory();
    state.screen = "home";
    renderHome();
  });
}

function renderPaketSelection() {
  const stase = state.selectedStase;
  const activeDraft = PAKET_LIST.map((paket) => getDraftForPaket(stase, paket)).find(Boolean);

  if (!stase) {
    renderHome();
    return;
  }

  app.innerHTML = `
    <main class="app-shell">
      <section class="card">
        <button class="ghost-button" data-action="back-home">
          ← Kembali ke Home
        </button>

        <div class="section-kicker">Pilih Paket</div>
        <h1>${escapeHtml(stase)}</h1>
        <p>Pilih paket soal. Paket kosong tetap ditampilkan tetapi belum bisa dikerjakan.</p>
        ${activeDraft ? `
          <div class="resume-banner">
            <div>
              <strong>Resume tersedia: ${escapeHtml(activeDraft.paket)}</strong>
              <span>Terakhir di soal ${Number(activeDraft.activeQuestion || 0) + 1}. Sisa waktu ${formatTime(Math.max(0, Math.ceil(((Number(activeDraft.endsAt) || 0) - (activeDraft.isPaused && activeDraft.pausedAt ? Number(activeDraft.pausedAt) : Date.now())) / 1000)))}.</span>
            </div>
            <button class="primary-button" data-action="resume-active-draft">Lanjutkan</button>
          </div>
        ` : ""}

        <div class="paket-grid">
          ${PAKET_LIST.map((paket) => {
            const count = getQuestionCountByStaseAndPaket(stase, paket);
            const disabled = count === 0;
            const draft = disabled ? null : getDraftForPaket(stase, paket);

            return `
              <button class="paket-card ${disabled ? "is-disabled" : ""} ${draft ? "has-draft" : ""}" 
                data-paket="${escapeHtml(paket)}" 
                ${disabled ? "disabled" : ""}>
                <span>${escapeHtml(paket)}</span>
                <small>${disabled ? "Belum ada soal" : draft ? `Lanjutkan resume • soal ${Number(draft.activeQuestion || 0) + 1}/${count}` : `${count} soal`}</small>
              </button>
            `;
          }).join("")}
        </div>
      </section>
      ${renderStaseResultRecap(stase)}
    </main>
  `;

  document.querySelector('[data-action="back-home"]')?.addEventListener("click", () => {
    state.selectedStase = null;
    state.screen = "home";
    renderHome();
  });

  document.querySelector('[data-action="resume-active-draft"]')?.addEventListener("click", () => {
    resumeQuizDraft(activeDraft);
  });

  document.querySelectorAll(".paket-card:not(.is-disabled)").forEach((button) => {
    button.addEventListener("click", () => {
      state.selectedPaket = button.dataset.paket;
      const draft = getDraftForPaket(state.selectedStase, state.selectedPaket);
      if (draft) {
        resumeQuizDraft(draft);
        return;
      }
      startManualQuiz(state.selectedStase, state.selectedPaket);
    });
  });
}

function startManualQuiz(stase, paket) {
  const questions = getManualQuestionsByStaseAndPaket(stase, paket);

  if (!questions.length) {
    alert("Paket ini belum memiliki soal.");
    return;
  }

  state.questions = questions;
  state.answers = {};
  state.doubtfulAnswers = {};
  state.activeQuestion = 0;
  state.activeReviewQuestion = 0;
  state.durationSeconds = questions.length * 60;
  state.startedAt = Date.now();
  state.endsAt = state.startedAt + state.durationSeconds * 1000;
  state.submittedAt = null;
  state.isPaused = false;
  state.pausedAt = null;
  state.pausedTotalMs = 0;
  state.currentResultId = null;
  state.screen = "quiz";
  clearQuizDraft();

  renderQuiz();
  startTimer();
}

function getElapsedTime() {
  if (!state.startedAt) return "00:00";

  const end = state.submittedAt || state.pausedAt || Date.now();
  const activePauseMs = state.isPaused && state.pausedAt ? end - state.pausedAt : 0;
  const diff = Math.floor((end - state.startedAt - state.pausedTotalMs - activePauseMs) / 1000);
  const minutes = String(Math.floor(diff / 60)).padStart(2, "0");
  const seconds = String(diff % 60).padStart(2, "0");

  return `${minutes}:${seconds}`;
}

function getRemainingTime() {
  if (!state.endsAt || state.submittedAt) return 0;
  const now = state.isPaused && state.pausedAt ? state.pausedAt : Date.now();
  return Math.max(0, Math.ceil((state.endsAt - now) / 1000));
}

function formatTime(seconds) {
  const safeSeconds = Math.max(0, Number(seconds) || 0);
  const minutes = String(Math.floor(safeSeconds / 60)).padStart(2, "0");
  const remainingSeconds = String(safeSeconds % 60).padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
}

function updateTimerDisplay() {
  const timer = document.querySelector("#timer");
  const remaining = getRemainingTime();

  if (timer) {
    timer.textContent = formatTime(remaining);
    timer.closest(".timer-box")?.classList.toggle("is-low", remaining <= 60);
  }

  if (remaining <= 0 && state.screen === "quiz" && !state.submittedAt && !state.isPaused) {
    submitQuiz({ timedOut: true });
  }
}

function startTimer() {
  stopTimer();
  updateTimerDisplay();

  if (state.screen !== "quiz" || state.submittedAt || state.isPaused) return;

  state.timerInterval = window.setInterval(updateTimerDisplay, 1000);
}

function stopTimer() {
  if (state.timerInterval !== null) {
    window.clearInterval(state.timerInterval);
    state.timerInterval = null;
  }
}

function pauseQuiz() {
  if (state.screen !== "quiz" || state.submittedAt || state.isPaused) return;
  state.isPaused = true;
  state.pausedAt = Date.now();
  stopTimer();
  writeQuizDraft();
  renderQuiz();
}

function resumeQuiz() {
  if (!state.isPaused || !state.pausedAt) return;
  const pausedMs = Date.now() - state.pausedAt;
  state.pausedTotalMs += pausedMs;
  state.endsAt += pausedMs;
  state.isPaused = false;
  state.pausedAt = null;
  writeQuizDraft();
  renderQuiz();
  startTimer();
}

async function saveCurrentResult(result) {
  if (state.currentResultId) return;

  const id = Date.now();
  const historyItem = {
    id,
    userName: getUserName(),
    stase: state.selectedStase,
    paket: state.selectedPaket,
    date: new Date(state.submittedAt || id).toISOString(),
    score: result.score,
    correct: result.correct,
    wrong: result.wrong,
    empty: result.empty,
    total: result.total,
    submateriStats: result.submateriStats,
    weakest: result.weakest,
  };

  const savedResult = await saveResult(historyItem);
  appData.history = [{ ...historyItem, ...savedResult }, ...appData.history];
  state.currentResultId = id;
}

async function submitQuiz({ timedOut = false } = {}) {
  if (state.submittedAt || state.screen !== "quiz") return;

  stopTimer();
  state.submittedAt = Date.now();
  state.screen = "result";
  clearQuizDraft();

  const result = calculateResult();
  try {
    await saveCurrentResult(result);
    renderResult({ timedOut });
  } catch (error) {
    state.submittedAt = null;
    state.screen = "quiz";
    state.endsAt = Date.now() + Math.max(getRemainingTime(), 1) * 1000;
    writeQuizDraft();
    renderQuiz();
    startTimer();
    alert(`Hasil belum dapat disimpan: ${error.message}`);
  }
}

function renderQuestionNavigator() {
  return `
    <div class="question-nav">
      ${state.questions.map((_, index) => {
        const isActive = index === state.activeQuestion;
        const isAnswered = state.answers[index] !== undefined;
        const isDoubtful = Boolean(state.doubtfulAnswers[index]);

        return `
          <button class="number-button ${isActive ? "active" : ""} ${isAnswered ? "answered" : ""} ${isDoubtful ? "doubtful" : ""}" data-index="${index}">
            ${index + 1}
          </button>
        `;
      }).join("")}
    </div>
  `;
}

function renderQuiz() {
  const question = state.questions[state.activeQuestion];
  const progressStats = getQuizProgressStats();

  if (!question) {
    renderHome();
    return;
  }

  if (state.isPaused) {
    app.innerHTML = `
      <main class="app-shell profile-shell">
        <section class="card pause-card">
          <div class="section-kicker">${escapeHtml(state.selectedStase || "-")} • ${escapeHtml(state.selectedPaket || "-")}</div>
          <h1>Kuis Dijeda</h1>
          <p>Waktu kuis sedang berhenti. Lanjutkan saat kamu siap mengerjakan lagi.</p>
          <div class="timer-box pause-timer">
            Sisa Waktu <b id="timer">${formatTime(getRemainingTime())}</b>
          </div>
          <div class="pause-stats">
            <span>Dijawab <b>${progressStats.answered}/${progressStats.total}</b></span>
            <span>Ragu-ragu <b>${progressStats.doubtful}</b></span>
            <span>Belum dijawab <b>${progressStats.remaining}</b></span>
          </div>
          <div class="admin-actions">
            <button class="primary-button" data-action="resume-quiz">Lanjutkan Kuis</button>
            <button class="ghost-button" data-action="exit-paused-quiz">Keluar ke Paket, Tetap Simpan Resume</button>
          </div>
        </section>
      </main>
    `;

    document.querySelector('[data-action="resume-quiz"]')?.addEventListener("click", resumeQuiz);
    document.querySelector('[data-action="exit-paused-quiz"]')?.addEventListener("click", () => {
      writeQuizDraft();
      state.screen = "paket";
      renderPaketSelection();
    });
    return;
  }

  const currentAnswer = state.answers[state.activeQuestion];
  const isDoubtful = Boolean(state.doubtfulAnswers[state.activeQuestion]);

  app.innerHTML = `
    <main class="quiz-shell">
      <section class="quiz-main card">
        <div class="quiz-topbar">
          <div>
            <div class="section-kicker">${escapeHtml(question.stase || "-")} • ${escapeHtml(question.paket || "-")}</div>
            <h2>Soal ${state.activeQuestion + 1} dari ${state.questions.length}</h2>
            <div class="quiz-status-row">
              <span>Dijawab ${progressStats.answered}/${progressStats.total}</span>
              <span>Ragu-ragu ${progressStats.doubtful}</span>
            </div>
          </div>
          <div class="quiz-top-actions">
            <div class="timer-box">
              Sisa Waktu <b id="timer">${formatTime(getRemainingTime())}</b>
            </div>
            <button class="ghost-button compact-button pause-top-button" data-action="pause-quiz">Pause Kuis</button>
          </div>
        </div>

        <p class="question-text">${escapeHtml(question.question)}</p>
        ${renderQuestionImage(question)}

        <div class="option-list">
          ${question.options.map((option, index) => `
            <button class="option-button ${currentAnswer === index ? "selected" : ""}" data-option="${index}">
              <b>${answerIndexToLetter(index)}.</b>
              <span>${escapeHtml(option)}</span>
            </button>
          `).join("")}
        </div>

        <div class="quiz-preferences">
          <button class="mark-button ${isDoubtful ? "active" : ""}" data-action="toggle-doubtful" type="button">
            ${isDoubtful ? "Ragu-ragu ditandai" : "Tandai Jawaban Ragu-ragu"}
          </button>
          <button class="mark-button ${state.autoNextEnabled ? "active" : ""}" data-action="toggle-auto-next" type="button">
            Auto next: ${state.autoNextEnabled ? "Aktif" : "Nonaktif"}
          </button>
        </div>

        <div class="quiz-actions">
          <button class="secondary-button" data-action="prev" ${state.activeQuestion === 0 ? "disabled" : ""}>
            Sebelumnya
          </button>
          <button class="secondary-button" data-action="next" ${state.activeQuestion === state.questions.length - 1 ? "disabled" : ""}>
            Selanjutnya
          </button>
          <button class="primary-button" data-action="submit">
            Submit Ujian
          </button>
        </div>
      </section>

      <aside class="quiz-sidebar card">
        <h3>Navigasi Soal</h3>
        ${renderQuestionNavigator()}
        <button class="ghost-button full-width" data-action="back-paket">
          Pause & Keluar ke Paket
        </button>
      </aside>
    </main>
  `;

  document.querySelectorAll(".option-button").forEach((button) => {
    button.addEventListener("click", () => {
      state.answers[state.activeQuestion] = Number(button.dataset.option);

      if (state.autoNextEnabled && state.activeQuestion < state.questions.length - 1) {
        state.activeQuestion += 1;
      }

      writeQuizDraft();
      renderQuiz();
    });
  });

  document.querySelectorAll(".number-button").forEach((button) => {
    button.addEventListener("click", () => {
      state.activeQuestion = Number(button.dataset.index);
      writeQuizDraft();
      renderQuiz();
    });
  });

  document.querySelector('[data-action="prev"]')?.addEventListener("click", () => {
    if (state.activeQuestion > 0) {
      state.activeQuestion -= 1;
      writeQuizDraft();
      renderQuiz();
    }
  });

  document.querySelector('[data-action="next"]')?.addEventListener("click", () => {
    if (state.activeQuestion < state.questions.length - 1) {
      state.activeQuestion += 1;
      writeQuizDraft();
      renderQuiz();
    }
  });

  document.querySelector('[data-action="toggle-doubtful"]')?.addEventListener("click", () => {
    if (state.doubtfulAnswers[state.activeQuestion]) {
      delete state.doubtfulAnswers[state.activeQuestion];
    } else {
      state.doubtfulAnswers[state.activeQuestion] = true;
    }
    writeQuizDraft();
    renderQuiz();
  });

  document.querySelector('[data-action="toggle-auto-next"]')?.addEventListener("click", () => {
    state.autoNextEnabled = !state.autoNextEnabled;
    localStorage.setItem(AUTO_NEXT_KEY, String(state.autoNextEnabled));
    writeQuizDraft();
    renderQuiz();
  });

  document.querySelector('[data-action="submit"]')?.addEventListener("click", () => {
    const unanswered = state.questions.length - Object.keys(state.answers).length;
    const message = unanswered
      ? `Masih ada ${unanswered} soal belum dijawab. Tetap submit?`
      : "Yakin ingin submit ujian?";

    if (!confirm(message)) return;

    submitQuiz();
  });

  document.querySelectorAll('[data-action="pause-quiz"]').forEach((button) => {
    button.addEventListener("click", pauseQuiz);
  });

  document.querySelector('[data-action="back-paket"]')?.addEventListener("click", () => {
    if (!confirm("Pause dan keluar ke daftar paket? Progres saat ini akan muncul sebagai Resume.")) return;

    writeQuizDraft();
    stopTimer();
    state.isPaused = true;
    state.pausedAt = state.pausedAt || Date.now();
    writeQuizDraft();
    state.screen = "paket";
    renderPaketSelection();
  });
}

function calculateResult() {
  let correct = 0;
  let wrong = 0;
  let empty = 0;

  const submateriMap = {};

  state.questions.forEach((question, index) => {
    const selected = state.answers[index];
    const submateri = question.submateri || question.category || "Tanpa submateri";

    if (!submateriMap[submateri]) {
      submateriMap[submateri] = {
        submateri,
        correct: 0,
        wrong: 0,
        empty: 0,
        total: 0,
      };
    }

    submateriMap[submateri].total += 1;

    if (selected === undefined) {
      empty += 1;
      submateriMap[submateri].empty += 1;
      return;
    }

    if (selected === question.answer) {
      correct += 1;
      submateriMap[submateri].correct += 1;
    } else {
      wrong += 1;
      submateriMap[submateri].wrong += 1;
    }
  });

  const total = state.questions.length;
  const score = total ? Math.round((correct / total) * 100) : 0;

  const submateriStats = Object.values(submateriMap).map((item) => ({
    ...item,
    accuracy: item.total ? Math.round((item.correct / item.total) * 100) : 0,
  }));

  const weakest = [...submateriStats]
    .filter((item) => item.wrong > 0 || item.empty > 0)
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);

  return {
    correct,
    wrong,
    empty,
    total,
    score,
    submateriStats,
    weakest,
  };
}

function renderResult({ timedOut = false } = {}) {
  stopTimer();
  const result = calculateResult();

  app.innerHTML = `
    <main class="app-shell">
      <section class="card result-hero">
        <div class="section-kicker">Hasil Ujian</div>
        <h1>Nilai: ${result.score}</h1>
        <p>${escapeHtml(state.selectedStase || "-")} • ${escapeHtml(state.selectedPaket || "-")} • Waktu ${getElapsedTime()}</p>
        ${timedOut ? `<div class="notice-box">Waktu habis. Jawaban kamu telah disubmit otomatis.</div>` : ""}

        <div class="result-grid">
          <div class="result-box">
            <strong>${result.correct}</strong>
            <span>Benar</span>
          </div>
          <div class="result-box">
            <strong>${result.wrong}</strong>
            <span>Salah</span>
          </div>
          <div class="result-box">
            <strong>${result.empty}</strong>
            <span>Kosong</span>
          </div>
          <div class="result-box">
            <strong>${result.total}</strong>
            <span>Total</span>
          </div>
        </div>

        <div class="admin-actions">
          <button class="primary-button" data-action="review">
            Lihat Pembahasan
          </button>
          <button class="secondary-button" data-action="back-paket">
            Kembali ke Paket
          </button>
          <button class="ghost-button" data-action="home">
            Home
          </button>
        </div>
      </section>

      <section class="card">
        <div class="section-kicker">Rekap Submateri</div>
        <h2>Benar dan Salah per Submateri</h2>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Submateri</th>
                <th>Benar</th>
                <th>Salah</th>
                <th>Kosong</th>
                <th>Total</th>
                <th>Akurasi</th>
              </tr>
            </thead>
            <tbody>
              ${result.submateriStats.map((item) => `
                <tr>
                  <td>${escapeHtml(item.submateri)}</td>
                  <td>${item.correct}</td>
                  <td>${item.wrong}</td>
                  <td>${item.empty}</td>
                  <td>${item.total}</td>
                  <td>${item.accuracy}%</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        <h3>Submateri yang perlu diulang</h3>
        ${
          result.weakest.length
            ? `<ol>${result.weakest.slice(0, 5).map((item) => `
                <li>${escapeHtml(item.submateri)} — akurasi ${item.accuracy}%</li>
              `).join("")}</ol>`
            : `<p>Bagus. Tidak ada submateri yang salah pada paket ini.</p>`
        }
      </section>
    </main>
  `;

  document.querySelector('[data-action="review"]')?.addEventListener("click", () => {
    state.activeReviewQuestion = 0;
    state.screen = "review";
    renderReview();
  });

  document.querySelector('[data-action="back-paket"]')?.addEventListener("click", () => {
    state.screen = "paket";
    renderPaketSelection();
  });

  document.querySelector('[data-action="home"]')?.addEventListener("click", () => {
    state.screen = "home";
    renderHome();
  });
}

function getReviewStatus(question, selected) {
  if (selected === undefined) return "empty";
  return selected === question.answer ? "correct" : "wrong";
}

function renderReviewNavigator() {
  return `
    <div class="question-nav review-nav">
      ${state.questions.map((question, index) => {
        const status = getReviewStatus(question, state.answers[index]);
        return `
          <button
            class="number-button review-number ${index === state.activeReviewQuestion ? "active" : ""} ${status}"
            data-review-index="${index}"
            aria-label="Review soal ${index + 1}"
          >
            ${index + 1}
          </button>
        `;
      }).join("")}
    </div>
  `;
}

function renderReview() {
  const index = state.activeReviewQuestion;
  const question = state.questions[index];

  if (!question) {
    state.screen = "result";
    renderResult();
    return;
  }

  const selected = state.answers[index];
  const isDoubtful = Boolean(state.doubtfulAnswers[index]);
  const status = getReviewStatus(question, selected);
  const statusLabel = status === "correct" ? "Benar" : status === "wrong" ? "Salah" : "Kosong";

  app.innerHTML = `
    <main class="quiz-shell review-shell">
      <section class="quiz-main card">
        <div class="review-header">
          <div>
            <div class="section-kicker">Review Jawaban</div>
            <h1>Soal ${index + 1} dari ${state.questions.length}</h1>
          </div>
          <span class="status-badge ${status}">${statusLabel}</span>
        </div>

        <div class="question-meta review-meta">
          <span>${escapeHtml(question.stase || "-")}</span>
          <span>${escapeHtml(question.paket || "-")}</span>
          <span>Submateri: ${escapeHtml(question.submateri || question.category || "-")}</span>
        </div>

        <article class="review-question-card">
          <p class="question-text">${escapeHtml(question.question)}</p>
          ${renderQuestionImage(question)}

          <div class="review-option-list">
            ${question.options.map((option, optionIndex) => {
              const isAnswer = optionIndex === question.answer;
              const isSelected = optionIndex === selected;
              const classes = [
                "review-option",
                isAnswer ? "is-correct-answer" : "",
                isSelected && !isAnswer ? "is-wrong-answer" : "",
                isSelected ? "is-user-answer" : "",
              ].filter(Boolean).join(" ");

              const labels = [
                isAnswer ? `<span class="option-label correct-label">Jawaban benar</span>` : "",
                isSelected ? `<span class="option-label user-label">Jawaban kamu</span>` : "",
              ].join("");

              return `
                <div class="${classes}">
                  <b>${answerIndexToLetter(optionIndex)}.</b>
                  <span class="option-copy">${escapeHtml(option)}</span>
                  <span class="option-labels">${labels}</span>
                </div>
              `;
            }).join("")}
          </div>

          <div class="answer-summary">
            <span>Jawaban kamu: <b>${selected === undefined ? "Kosong" : answerIndexToLetter(selected)}</b></span>
            <span>Kunci: <b>${answerIndexToLetter(question.answer)}</b></span>
            ${isDoubtful ? `<span>Ditandai: <b>Ragu-ragu</b></span>` : ""}
          </div>

          <div class="explanation-box">
            <h3>Pembahasan</h3>
            ${renderExplanationBlocks(question.explanation)}
          </div>
        </article>

        <div class="quiz-actions review-actions">
          <button class="secondary-button" data-action="review-prev" ${index === 0 ? "disabled" : ""}>
            Sebelumnya
          </button>
          <button class="secondary-button" data-action="review-next" ${index === state.questions.length - 1 ? "disabled" : ""}>
            Selanjutnya
          </button>
          <button class="primary-button" data-action="back-result">
            Kembali ke Hasil
          </button>
        </div>
      </section>

      <aside class="quiz-sidebar card">
        <h3>Navigasi Review</h3>
        <p class="sidebar-copy">Pilih nomor soal untuk membuka pembahasannya.</p>
        ${renderReviewNavigator()}
        <div class="review-legend">
          <span><i class="legend-dot correct"></i> Benar</span>
          <span><i class="legend-dot wrong"></i> Salah</span>
          <span><i class="legend-dot empty"></i> Kosong</span>
        </div>
      </aside>
    </main>
  `;

  document.querySelectorAll("[data-review-index]").forEach((button) => {
    button.addEventListener("click", () => {
      state.activeReviewQuestion = Number(button.dataset.reviewIndex);
      renderReview();
    });
  });

  document.querySelector('[data-action="review-prev"]')?.addEventListener("click", () => {
    if (state.activeReviewQuestion > 0) {
      state.activeReviewQuestion -= 1;
      renderReview();
    }
  });

  document.querySelector('[data-action="review-next"]')?.addEventListener("click", () => {
    if (state.activeReviewQuestion < state.questions.length - 1) {
      state.activeReviewQuestion += 1;
      renderReview();
    }
  });

  document.querySelector('[data-action="back-result"]')?.addEventListener("click", () => {
    state.screen = "result";
    renderResult();
  });
}

async function bootstrapApp() {
  try {
    renderLoading();
    const backend = await initializeFirebaseService();
    appData.mode = backend.mode || getDataMode();
    appData.isAdmin = Boolean(backend.isAdmin);
    appData.userName = await getProfileName();
    await Promise.all([refreshQuestions(), refreshHistory()]);
    renderHome();
  } catch (error) {
    renderAppError(error);
  }
}

bootstrapApp();
