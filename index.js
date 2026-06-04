require('dotenv').config();
const express = require('express');
const multer = require('multer');
const cors = require('cors');
const SftpClient = require('ssh2-sftp-client');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 4000;

// ─── CORS ──────────────────────────────────────────────────────────────────────
// Allow your Vercel frontend origin. Set FRONTEND_URL in .env for production.
app.use(
  cors({
    origin: process.env.FRONTEND_URL || '*',
    methods: ['GET', 'POST'],
  })
);

// ─── Multer (in-memory storage) ────────────────────────────────────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB per file
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  },
});

// ─── Health check ──────────────────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok' }));

// ─── Upload endpoint ───────────────────────────────────────────────────────────
app.post(
  '/upload',
  upload.fields([
    { name: 'urea', maxCount: 1 },
    { name: 'dap', maxCount: 1 },
  ]),
  async (req, res) => {
    const files = req.files || {};

    if (!files.urea && !files.dap) {
      return res.status(400).json({ success: false, message: 'No files received.' });
    }

    const sftp = new SftpClient();

    try {
      // ── SFTP connection ──────────────────────────────────────────────────────
      await sftp.connect({
        host: process.env.SFTP_HOST || '182.66.92.170',
        port: parseInt(process.env.SFTP_PORT || '2222'),
        username: process.env.SFTP_USER || 'devops',
        privateKey: fs.readFileSync(
          process.env.SFTP_KEY_PATH || path.join(__dirname, 'keys', 'id_ed25519')
        ),
      });

      const remoteDir =
        process.env.SFTP_REMOTE_DIR || '/home/devops/Apps/MaidcAutoBot/services/files/';

      const uploaded = [];

      // ── Upload UREA ──────────────────────────────────────────────────────────
      if (files.urea) {
        const ureaBuffer = files.urea[0].buffer;
        await sftp.put(ureaBuffer, remoteDir + 'urea.pdf');
        uploaded.push('urea.pdf');
      }

      // ── Upload DAP ───────────────────────────────────────────────────────────
      if (files.dap) {
        const dapBuffer = files.dap[0].buffer;
        await sftp.put(dapBuffer, remoteDir + 'dap.pdf');
        uploaded.push('dap.pdf');
      }

      await sftp.end();

      return res.json({
        success: true,
        message: `Successfully uploaded: ${uploaded.join(', ')}`,
        files: uploaded,
      });
    } catch (err) {
      console.error('SFTP error:', err.message);
      try { await sftp.end(); } catch (_) {}
      return res.status(500).json({
        success: false,
        message: 'Upload failed: ' + err.message,
      });
    }
  }
);

// ─── Global error handler ──────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error(err.message);
  res.status(400).json({ success: false, message: err.message });
});

app.listen(PORT, () => {
  console.log(`✅  Backend running on http://localhost:${PORT}`);
});
