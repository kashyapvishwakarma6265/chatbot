require("dotenv").config();

const express = require("express");
const multer = require("multer");
const cors = require("cors");
const SftpClient = require("ssh2-sftp-client");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 4000;

/* -------------------------------------------------------------------------- */
/*                                  CORS                                      */
/* -------------------------------------------------------------------------- */

const allowedOrigin =
  process.env.FRONTEND_URL || "https://chatbot-beta-lime.vercel.app";

app.use(
  cors({
    origin: allowedOrigin,
    methods: ["GET", "POST", "OPTIONS"],
    credentials: true,
  }),
);

app.options("*", cors());

/* -------------------------------------------------------------------------- */
/*                                 MULTER                                     */
/* -------------------------------------------------------------------------- */

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are allowed"));
    }
  },
});

/* -------------------------------------------------------------------------- */
/*                               HEALTH CHECK                                 */
/* -------------------------------------------------------------------------- */

app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    status: "running",
    timestamp: new Date().toISOString(),
  });
});

/* -------------------------------------------------------------------------- */
/*                                 UPLOAD                                     */
/* -------------------------------------------------------------------------- */

app.post(
  "/upload",
  upload.fields([
    { name: "urea", maxCount: 1 },
    { name: "dap", maxCount: 1 },
  ]),
  async (req, res) => {
    console.log("=================================");
    console.log("Upload request received");
    console.log("Time:", new Date().toISOString());
    console.log("=================================");

    const files = req.files || {};

    if (!files.urea && !files.dap) {
      return res.status(400).json({
        success: false,
        message: "No PDF files uploaded",
      });
    }

    const sftp = new SftpClient();

    try {
      console.log("Preparing SFTP connection...");

      const keyPath =
        process.env.SFTP_KEY_PATH || path.join(__dirname, "keys", "id_ed25519");

      if (!fs.existsSync(keyPath)) {
        throw new Error(`Private key not found: ${keyPath}`);
      }

      const privateKey = fs.readFileSync(keyPath);

      console.log("Connecting to SFTP...");
      console.log("Host:", process.env.SFTP_HOST);
      console.log("Port:", process.env.SFTP_PORT);
      console.log("User:", process.env.SFTP_USER);

      await sftp.connect({
        host: process.env.SFTP_HOST,
        port: parseInt(process.env.SFTP_PORT || "22"),
        username: process.env.SFTP_USER,
        privateKey,
        readyTimeout: 30000,
      });

      console.log("SFTP Connected Successfully");

      const remoteDir =
        process.env.SFTP_REMOTE_DIR ||
        "/home/devops/Apps/MaidcAutoBot/services/files/";

      const uploadedFiles = [];

      /* ------------------------------- UREA PDF ------------------------------ */

      if (files.urea?.length) {
        console.log("Uploading urea.pdf");

        await sftp.put(files.urea[0].buffer, `${remoteDir}urea.pdf`);

        uploadedFiles.push("urea.pdf");
      }

      /* -------------------------------- DAP PDF ----------------------------- */

      if (files.dap?.length) {
        console.log("Uploading dap.pdf");

        await sftp.put(files.dap[0].buffer, `${remoteDir}dap.pdf`);

        uploadedFiles.push("dap.pdf");
      }

      await sftp.end();

      console.log("Upload Complete:", uploadedFiles);

      return res.status(200).json({
        success: true,
        files: uploadedFiles,
        message: `Uploaded successfully: ${uploadedFiles.join(", ")}`,
      });
    } catch (error) {
      console.error("=================================");
      console.error("UPLOAD ERROR");
      console.error(error);
      console.error("=================================");

      try {
        await sftp.end();
      } catch (_) {}

      return res.status(500).json({
        success: false,
        error: error.message,
      });
    }
  },
);

/* -------------------------------------------------------------------------- */
/*                              ERROR HANDLER                                 */
/* -------------------------------------------------------------------------- */

app.use((err, _req, res, _next) => {
  console.error("Global Error:", err);

  return res.status(400).json({
    success: false,
    message: err.message,
  });
});

/* -------------------------------------------------------------------------- */
/*                                SERVER START                                */
/* -------------------------------------------------------------------------- */

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Allowed Origin: ${allowedOrigin}`);
});
