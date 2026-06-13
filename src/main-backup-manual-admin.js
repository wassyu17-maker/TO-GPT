import * as pdfjsLib from "./vendor/pdf.min.mjs";
import { parseQuestionPdf, textItemsToLines } from "./question-parser.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;

const app = document.querySelector("#app");

const state = {
  screen: "home",
  file: null,
  extractedText: "",
  extractedPages: [],
  pageCount: 0,
  questionCount: 5,
  difficulty: "Campuran",
  questions: [],
  answers: {},
  activeQuestion: 0,
  startedAt: null,
};

async function generateQuestionsWithAI(extractedText, count = 5) {
  const response = await fetch("http://localhost:3001/api/generate-questions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      text: extractedText,
      count,
    }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Gagal membuat soal dengan AI.");
  }

  return data.questions;
}

function normalizeAiQuestions(aiQuestions) {
  return aiQuestions.map((q, index) => ({
    id: index + 1,
    question: q.question,
    options: [q.options.A, q.options.B, q.options.C, q.options.D, q.options.E],
    answer: ["A", "B", "C", "D", "E"].indexOf(q.correctAnswer),
    explanation: q.explanation,
    category: q.category || "Materi PDF",
    difficulty: q.difficulty || "Campuran",
    page: null,
  }));
}

const sampleQuestions = [
  {
    question: "Apa fungsi utama fotosintesis bagi tumbuhan?",
    options: ["Menghasilkan energi kimia dari cahaya", "Menyerap mineral dari tanah", "Mengangkut air ke daun", "Melindungi tumbuhan dari hama"],
    answer: 0,
    explanation: "Fotosintesis mengubah energi cahaya menjadi energi kimia yang disimpan dalam bentuk glukosa.",
    source: "Halaman 2",
  },
  {
    question: "Organel sel yang menjadi tempat utama fotosintesis adalah...",
    options: ["Mitokondria", "Nukleus", "Kloroplas", "Ribosom"],
    answer: 2,
    explanation: "Kloroplas mengandung klorofil yang menangkap energi cahaya untuk proses fotosintesis.",
    source: "Halaman 3",
  },
  {
    question: "Bahan baku yang diperlukan dalam proses fotosintesis adalah...",
    options: ["Oksigen dan glukosa", "Karbon dioksida dan air", "Nitrogen dan mineral", "Glukosa dan air"],
    answer: 1,
    explanation: "Tumbuhan menggunakan karbon dioksida dari udara dan air dari tanah untuk menghasilkan glukosa dan oksigen.",
    source: "Halaman 4",
  },
  {
    question: "Mengapa daun umumnya berwarna hijau?",
    options: ["Memantulkan cahaya hijau", "Menyerap cahaya hijau", "Tidak memiliki pigmen", "Mengandung banyak oksigen"],
    answer: 0,
    explanation: "Klorofil lebih banyak menyerap cahaya merah dan biru, sementara cahaya hijau dipantulkan.",
    source: "Halaman 5",
  },
  {
    question: "Hasil fotosintesis yang dilepaskan ke udara adalah...",
    options: ["Karbon dioksida", "Nitrogen", "Oksigen", "Hidrogen"],
    answer: 2,
    explanation: "Oksigen merupakan produk samping fotosintesis yang dilepaskan melalui stomata.",
    source: "Halaman 6",
  },
  {
    question: "Bagian daun yang mengatur pertukaran gas disebut...",
    options: ["Xilem", "Floem", "Stomata", "Kutikula"],
    answer: 2,
    explanation: "Stomata adalah pori-pori daun yang mengatur masuknya karbon dioksida serta keluarnya oksigen dan uap air.",
    source: "Halaman 7",
  },
  {
    question: "Energi hasil fotosintesis mula-mula disimpan dalam bentuk...",
    options: ["Protein", "Glukosa", "Lemak", "Mineral"],
    answer: 1,
    explanation: "Glukosa adalah molekul gula yang menjadi bentuk awal penyimpanan energi hasil fotosintesis.",
    source: "Halaman 8",
  },
  {
    question: "Faktor berikut yang tidak langsung memengaruhi laju fotosintesis adalah...",
    options: ["Intensitas cahaya", "Kadar karbon dioksida", "Suhu", "Warna akar"],
    answer: 3,
    explanation: "Intensitas cahaya, kadar karbon dioksida, dan suhu merupakan faktor utama; warna akar tidak berpengaruh langsung.",
    source: "Halaman 9",
  },
  {
    question: "Jaringan yang membawa air dari akar menuju daun adalah...",
    options: ["Floem", "Xilem", "Epidermis", "Meristem"],
    answer: 1,
    explanation: "Xilem mengangkut air dan mineral dari akar ke bagian atas tumbuhan, termasuk daun.",
    source: "Halaman 10",
  },
  {
    question: "Peran cahaya matahari dalam fotosintesis adalah sebagai...",
    options: ["Bahan baku", "Produk akhir", "Sumber energi", "Katalis kimia"],
    answer: 2,
    explanation: "Cahaya matahari menyediakan energi yang dibutuhkan untuk mengubah air dan karbon dioksida menjadi glukosa.",
    source: "Halaman 11",
  },
];

function shell(content, step = 1) {
  return `
    <div class="app-shell">
      <header class="topbar">
        <button class="brand" data-action="home" aria-label="Kembali ke beranda">
          <span class="brand-mark">u</span>
          <span>ujiin</span>
        </button>
        <div class="stepper" aria-label="Progres pembuatan tryout">
          ${[
            ["1", "Unggah materi"],
            ["2", "Tinjau soal"],
            ["3", "Mulai tryout"],
          ].map(([number, label], index) => `
            <div class="step ${step >= index + 1 ? "active" : ""}">
              <span>${step > index + 1 ? "✓" : number}</span>
              <b>${label}</b>
            </div>
            ${index < 2 ? '<i class="step-line"></i>' : ""}
          `).join("")}
        </div>
        <button class="help-button" data-action="show-help">? <span>Bantuan</span></button>
      </header>
      ${content}
    </div>
  `;
}

function renderHome() {
  app.innerHTML = shell(`
    <main class="home">
      <section class="hero-copy">
        <span class="eyebrow"><i></i> Dibuat untuk belajar lebih cerdas</span>
        <h1>Ubah materi PDF jadi <em>tryout interaktif.</em></h1>
        <p>Unggah materi belajarmu. Kami bantu susun soal, pembahasan, dan hasil evaluasi dalam hitungan menit.</p>
        <div class="trust-row">
          <span>✓ Soal sesuai materi</span>
          <span>✓ Ada pembahasan</span>
          <span>✓ Hasil instan</span>
        </div>
      </section>

      <section class="upload-card">
        <div class="upload-heading">
          <span class="doc-icon">▤</span>
          <div><h2>Mulai dari materimu</h2><p>Unggah satu dokumen PDF</p></div>
        </div>
        <label class="drop-zone ${state.file ? "has-file" : ""}" id="drop-zone">
          <input id="file-input" type="file" accept="application/pdf,.pdf" />
          ${state.file ? `
            <span class="file-badge">PDF</span>
            <strong>${escapeHtml(state.file.name)}</strong>
            <small>${formatBytes(state.file.size)} · Siap diproses</small>
            <button class="text-button" type="button" data-action="remove-file">Ganti dokumen</button>
          ` : `
            <span class="upload-icon">↥</span>
            <strong>Tarik PDF ke sini</strong>
            <small>atau <u>pilih dari perangkat</u></small>
            <span class="file-limit">PDF · Maksimal 20 MB</span>
          `}
        </label>
        <div class="settings-row">
          <label>Jumlah soal
            <select id="question-count">
              ${[5, 10, 15, 20].map(n => `<option ${state.questionCount === n ? "selected" : ""}>${n} soal</option>`).join("")}
            </select>
          </label>
          <label>Tingkat kesulitan
            <select id="difficulty">
              ${["Mudah", "Sedang", "Sulit", "Campuran"].map(value => `<option ${state.difficulty === value ? "selected" : ""}>${value}</option>`).join("")}
            </select>
          </label>
        </div>
        <button class="primary-button" data-action="generate" ${state.file ? "" : "disabled"}>
          <span>✦</span> Buat soal dari PDF <b>→</b>
        </button>
        ${state.file ? "" : '<button class="demo-button" data-action="demo">Belum punya PDF? Coba materi demo</button>'}
        <p class="privacy-note">◉ Dokumenmu diproses dengan aman dan tidak dibagikan.</p>
      </section>
    </main>
    <section class="how-it-works">
      <span class="section-label">CARA KERJANYA</span>
      <div class="feature-grid">
        <article><b>01</b><span>↥</span><h3>Unggah materi</h3><p>Pilih PDF yang ingin kamu pelajari.</p></article>
        <article><b>02</b><span>✦</span><h3>Soal dibuatkan</h3><p>Materi diolah jadi soal yang relevan.</p></article>
        <article><b>03</b><span>✓</span><h3>Kerjakan & evaluasi</h3><p>Dapatkan skor dan pembahasan lengkap.</p></article>
      </div>
    </section>
  `, 1);
  bindCommonEvents();
  bindHomeEvents();
}

function renderLoading() {
  app.innerHTML = shell(`
    <main class="center-screen">
      <div class="processing-card">
        <div class="orbit"><span>✦</span></div>
        <span class="eyebrow"><i></i> Sedang bekerja</span>
        <h1>Menyusun tryout-mu...</h1>
        <p>Kami sedang membaca dokumen dan mengenali struktur soal di setiap halaman.</p>
        <div class="progress-track"><i id="progress-bar"></i></div>
        <div class="process-list">
          <span class="done">✓ Membuka dokumen PDF</span>
          <span id="process-two">○ Mengekstrak teks per halaman</span>
          <span id="process-three">○ Mengenali soal, pilihan & kunci</span>
        </div>
      </div>
    </main>
  `, 1);
  bindCommonEvents();
}

function renderReview() {
  app.innerHTML = shell(`
    <main class="review-page">
      <div class="page-heading">
        <div><span class="eyebrow"><i></i> Soal berhasil dibuat</span><h1>Tinjau sebelum mulai</h1><p>Cek soal yang disusun dari <b>${escapeHtml(state.file?.name || "materi.pdf")}</b>.</p></div>
        <div class="summary-chip"><strong>${state.questions.length}</strong><span>soal<br>${state.difficulty.toLowerCase()}</span></div>
      </div>
      <div class="review-layout">
        <div class="question-preview-list">
          ${state.questions.map((question, index) => `
            <article class="preview-card">
              <header><span>SOAL ${index + 1}</span><small>${question.source}</small></header>
              <h3>${escapeHtml(question.question)}</h3>
              <div class="mini-options">
                ${question.options.map((option, optionIndex) => `<span class="${optionIndex === question.answer ? "correct" : ""}"><i>${String.fromCharCode(65 + optionIndex)}</i>${escapeHtml(option)}</span>`).join("")}
              </div>
              <details><summary>Lihat pembahasan</summary><p>${escapeHtml(question.explanation)}</p></details>
            </article>
          `).join("")}
        </div>
        <aside class="review-sidebar">
          <div class="source-card">
            <span>▤</span><div><small>SUMBER MATERI</small><strong>${escapeHtml(state.file?.name || "materi.pdf")}</strong><p>${state.pageCount || "Beberapa"} halaman terbaca</p></div>
          </div>
          <div class="info-box"><b>Sudah siap?</b><p>Kamu masih bisa kembali dan mengganti pengaturan sebelum memulai.</p></div>
          <button class="primary-button" data-action="start-quiz">Mulai tryout <b>→</b></button>
          <button class="secondary-button" data-action="home">← Ganti pengaturan</button>
        </aside>
      </div>
    </main>
  `, 2);
  bindCommonEvents();
}

function renderQuiz() {
  const question = state.questions[state.activeQuestion];
  const answeredCount = Object.keys(state.answers).length;
  app.innerHTML = `
    <div class="quiz-shell">
      <header class="quiz-header">
        <button class="brand" data-action="home"><span class="brand-mark">u</span><span>ujiin</span></button>
        <div class="quiz-title"><b>${escapeHtml(state.file?.name.replace(/\.pdf$/i, "") || "Tryout")}</b><span>${state.questions.length} soal · ${state.difficulty}</span></div>
        <div class="timer"><small>SISA WAKTU</small><strong id="timer">15:00</strong></div>
      </header>
      <div class="quiz-body">
        <aside class="question-nav">
          <span>NAVIGASI SOAL</span>
          <div>${state.questions.map((_, index) => `<button data-question="${index}" class="${index === state.activeQuestion ? "active" : ""} ${state.answers[index] !== undefined ? "answered" : ""}">${index + 1}</button>`).join("")}</div>
          <p><i></i> Terjawab <b>${answeredCount}/${state.questions.length}</b></p>
        </aside>
        <main class="question-stage">
          <div class="question-card">
            <header><span>SOAL ${state.activeQuestion + 1} DARI ${state.questions.length}</span><small>▤ ${question.source}</small></header>
            <h2>${escapeHtml(question.question)}</h2>
            <div class="option-list">
              ${question.options.map((option, index) => `
                <button data-option="${index}" class="${state.answers[state.activeQuestion] === index ? "selected" : ""}">
                  <i>${String.fromCharCode(65 + index)}</i><span>${escapeHtml(option)}</span><b>✓</b>
                </button>
              `).join("")}
            </div>
          </div>
          <div class="quiz-actions">
            <button class="secondary-button" data-action="previous" ${state.activeQuestion === 0 ? "disabled" : ""}>← Sebelumnya</button>
            ${state.activeQuestion === state.questions.length - 1
              ? '<button class="primary-button finish-button" data-action="finish">Selesaikan tryout ✓</button>'
              : '<button class="primary-button" data-action="next">Selanjutnya →</button>'}
          </div>
        </main>
      </div>
    </div>
  `;
  bindCommonEvents();
  bindQuizEvents();
  updateTimer();
}

function renderResult() {
  const correct = state.questions.filter((q, i) => state.answers[i] === q.answer).length;
  const score = Math.round((correct / state.questions.length) * 100);
  const minutes = Math.max(1, Math.round((Date.now() - state.startedAt) / 60000));
  app.innerHTML = shell(`
    <main class="result-page">
      <section class="score-hero">
        <span class="eyebrow"><i></i> Tryout selesai</span>
        <div class="score-ring" style="--score:${score * 3.6}deg"><div><strong>${score}</strong><span>/ 100</span></div></div>
        <h1>${score >= 80 ? "Hebat, pemahamanmu kuat!" : score >= 60 ? "Bagus, tinggal sedikit lagi!" : "Awal yang baik, ayo pelajari lagi."}</h1>
        <p>Lihat pembahasan di bawah untuk memperkuat bagian yang masih terlewat.</p>
        <div class="result-stats">
          <span><b class="green">${correct}</b>Jawaban benar</span>
          <span><b class="red">${state.questions.length - correct}</b>Perlu ditinjau</span>
          <span><b>${minutes}m</b>Waktu pengerjaan</span>
        </div>
      </section>
      <section class="discussion-section">
        <div class="discussion-heading"><div><span class="section-label">PEMBAHASAN</span><h2>Pelajari jawabanmu</h2></div><button class="secondary-button" data-action="retry">↻ Coba lagi</button></div>
        <div class="discussion-list">
          ${state.questions.map((q, i) => {
            const selected = state.answers[i];
            const isCorrect = selected === q.answer;
            return `<article class="discussion-card ${isCorrect ? "is-correct" : "is-wrong"}">
              <header><span>${isCorrect ? "✓ BENAR" : "× PERLU DITINJAU"}</span><small>Soal ${i + 1} · ${q.source}</small></header>
              <h3>${escapeHtml(q.question)}</h3>
              <p class="answer-line">Jawabanmu: <b>${selected === undefined ? "Tidak dijawab" : `${String.fromCharCode(65 + selected)}. ${escapeHtml(q.options[selected])}`}</b></p>
              ${!isCorrect ? `<p class="answer-line correct-answer">Jawaban benar: <b>${String.fromCharCode(65 + q.answer)}. ${escapeHtml(q.options[q.answer])}</b></p>` : ""}
              <div class="explanation"><b>✦ Pembahasan</b><p>${escapeHtml(q.explanation)}</p></div>
            </article>`;
          }).join("")}
        </div>
        <button class="primary-button back-home" data-action="home">Buat tryout baru →</button>
      </section>
    </main>
  `, 3);
  bindCommonEvents();
}

function bindCommonEvents() {
  document.querySelectorAll('[data-action="home"]').forEach(button => button.addEventListener("click", () => {
    state.screen = "home";
    state.answers = {};
    state.activeQuestion = 0;
    renderHome();
  }));
  document.querySelector('[data-action="show-help"]')?.addEventListener("click", () => {
    alert("Unggah PDF, pilih pengaturan soal, lalu klik “Buat soal dari PDF”. Versi MVP ini membuat simulasi soal untuk menunjukkan alur produk.");
  });
}

function bindHomeEvents() {
  const input = document.querySelector("#file-input");
  const dropZone = document.querySelector("#drop-zone");
  input?.addEventListener("change", event => setFile(event.target.files[0]));
  dropZone?.addEventListener("dragover", event => {
    event.preventDefault();
    dropZone.classList.add("dragging");
  });
  dropZone?.addEventListener("dragleave", () => dropZone.classList.remove("dragging"));
  dropZone?.addEventListener("drop", event => {
    event.preventDefault();
    dropZone.classList.remove("dragging");
    setFile(event.dataTransfer.files[0]);
  });
  document.querySelector('[data-action="remove-file"]')?.addEventListener("click", event => {
    event.preventDefault();
    state.file = null;
    renderHome();
  });
  document.querySelector("#question-count")?.addEventListener("change", event => {
    state.questionCount = parseInt(event.target.value, 10);
  });
  document.querySelector("#difficulty")?.addEventListener("change", event => {
    state.difficulty = event.target.value;
  });
  document.querySelector('[data-action="generate"]')?.addEventListener("click", generateQuestions);
  document.querySelector('[data-action="demo"]')?.addEventListener("click", () => {
    state.file = { name: "Biologi — Fotosintesis.pdf", size: 1240000, demo: true };
    state.pageCount = 12;
    generateQuestions();
  });
}

function bindQuizEvents() {
  document.querySelectorAll("[data-option]").forEach(button => button.addEventListener("click", () => {
    state.answers[state.activeQuestion] = Number(button.dataset.option);
    renderQuiz();
  }));
  document.querySelectorAll("[data-question]").forEach(button => button.addEventListener("click", () => {
    state.activeQuestion = Number(button.dataset.question);
    renderQuiz();
  }));
  document.querySelector('[data-action="previous"]')?.addEventListener("click", () => {
    state.activeQuestion -= 1;
    renderQuiz();
  });
  document.querySelector('[data-action="next"]')?.addEventListener("click", () => {
    state.activeQuestion += 1;
    renderQuiz();
  });
  document.querySelector('[data-action="finish"]')?.addEventListener("click", () => {
    if (Object.keys(state.answers).length < state.questions.length && !confirm("Masih ada soal yang belum dijawab. Tetap selesaikan tryout?")) return;
    state.screen = "result";
    renderResult();
  });
}

function setFile(file) {
  if (!file) return;
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    alert("Mohon pilih dokumen berformat PDF.");
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    alert("Ukuran PDF maksimal 20 MB.");
    return;
  }
  state.file = file;
  renderHome();
}

async function generateQuestions() {
  if (!state.file) return;
  state.screen = "loading";
  renderLoading();

  const progress = document.querySelector("#progress-bar");
  requestAnimationFrame(() => progress.style.width = "78%");

  try {
    if (state.file.demo) throw new Error("Demo document");
    const data = await state.file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data }).promise;
    state.pageCount = pdf.numPages;
    const pages = [];
    for (let pageNumber = 1; pageNumber <= Math.min(pdf.numPages, 30); pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push({
        pageNumber,
        text: textItemsToLines(content.items),
      });
    }
    state.extractedPages = pages;
    state.extractedText = pages.map(page => page.text).join("\n");
  } catch (error) {
    console.warn("PDF text extraction was unavailable; continuing with demo questions.", error);
    if (!state.file.demo) state.pageCount = 0;
  }

  document.querySelector("#process-two")?.classList.add("done");
  if (document.querySelector("#process-two")) document.querySelector("#process-two").textContent = "✓ Mengekstrak teks per halaman";
  progress.style.width = "92%";
  await delay(700);
  document.querySelector("#process-three")?.classList.add("done");
  if (document.querySelector("#process-three")) document.querySelector("#process-three").textContent = "✓ Mengenali soal, pilihan & kunci";
  progress.style.width = "100%";
  await delay(500);

  if (state.file.demo) {
    state.questions = makeDemoQuestions(state.questionCount);
  } else {
    const parsed = parseQuestionPdf(state.extractedPages, state.questionCount);
    state.questions = parsed.questions;

   if (!state.questions.length) {
  try {
    if (document.querySelector("#process-three")) {
      document.querySelector("#process-three").textContent = "✓ Membuat soal baru dengan AI";
    }

    const aiQuestions = await generateQuestionsWithAI(
      state.extractedText,
      state.questionCount
    );

    state.questions = normalizeAiQuestions(aiQuestions);
  } catch (error) {
    state.screen = "home";
    renderHome();

    const detail = parsed.detectedCount
      ? `Terdeteksi ${parsed.detectedCount} soal, tetapi kunci jawabannya tidak ditemukan.`
      : "Pola soal pilihan ganda belum ditemukan.";

    alert(`${detail}\n\nAI gagal membuat soal baru: ${error.message}`);
    return;
  }
}

    if (parsed.missingAnswers > 0) {
      alert(`${parsed.missingAnswers} soal dilewati karena tidak memiliki kunci jawaban.`);
    }
  }
  state.screen = "review";
  renderReview();
  document.querySelector('[data-action="start-quiz"]')?.addEventListener("click", () => {
    state.screen = "quiz";
    state.answers = {};
    state.activeQuestion = 0;
    state.startedAt = Date.now();
    renderQuiz();
  });
}

function makeDemoQuestions(count) {
  return Array.from({ length: count }, (_, index) => {
    const base = structuredClone(sampleQuestions[index % sampleQuestions.length]);
    if (state.pageCount) {
      base.source = `Halaman ${Math.min(state.pageCount, index + 1)}`;
    }
    return base;
  });
}

function updateTimer() {
  const timer = document.querySelector("#timer");
  if (!timer || state.screen !== "quiz") return;
  const elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
  const remaining = Math.max(0, 15 * 60 - elapsed);
  timer.textContent = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
  if (remaining > 0) setTimeout(updateTimer, 1000);
}

function formatBytes(bytes) {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

document.addEventListener("click", event => {
  const retry = event.target.closest('[data-action="retry"]');
  if (retry) {
    state.answers = {};
    state.activeQuestion = 0;
    state.startedAt = Date.now();
    state.screen = "quiz";
    renderQuiz();
  }
});

renderHome();
