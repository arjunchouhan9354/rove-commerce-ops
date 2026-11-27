import type { RequestHandler } from "express";
import multer from "multer";
import { AppError } from "../errors/AppError.js";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Accepts ONE file in the form field `file`, kept in memory (max 5 MB), so the service can
 * check its real type before anything is saved. Turns multer's errors into our JSON errors.
 */
export function singleFileUpload(): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  }).single("file");

  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        if (error.code === "LIMIT_FILE_SIZE") {
          return next(
            new AppError(
              413,
              "FILE_TOO_LARGE",
              "The file must be 5 MB or smaller"
            )
          );
        }
        return next(new AppError(400, "INVALID_UPLOAD", error.message));
      }
      if (error) return next(error);
      if (!req.file) {
        return next(
          new AppError(
            400,
            "FILE_REQUIRED",
            'Send the file in a form field named "file"'
          )
        );
      }
      next();
    });
  };
}
