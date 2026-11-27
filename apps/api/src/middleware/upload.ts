import type { RequestHandler } from "express";
import multer from "multer";
import { AppError } from "../errors/AppError.js";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

/** Turns multer's errors into our JSON errors. */
function translateUploadError(error: unknown): unknown {
  if (error instanceof multer.MulterError) {
    if (error.code === "LIMIT_FILE_SIZE") {
      return new AppError(
        413,
        "FILE_TOO_LARGE",
        "Each file must be 5 MB or smaller"
      );
    }
    if (
      error.code === "LIMIT_FILE_COUNT" ||
      error.code === "LIMIT_UNEXPECTED_FILE"
    ) {
      return new AppError(
        400,
        "TOO_MANY_FILES",
        "Too many files in one upload"
      );
    }
    return new AppError(400, "INVALID_UPLOAD", error.message);
  }
  return error;
}

/**
 * Accepts ONE file in the form field `file`, kept in memory (max 5 MB), so the service can
 * check its real type before anything is saved.
 */
export function singleFileUpload(): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  }).single("file");

  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      if (error) return next(translateUploadError(error));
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

/**
 * Accepts up to `maxFiles` optional files in the form field `files` (5 MB each), plus normal
 * text fields, which arrive in req.body as strings.
 */
export function multiFileUpload(maxFiles: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: maxFiles, fields: 10 },
  }).array("files", maxFiles);

  return (req, res, next) => {
    upload(req, res, (error: unknown) =>
      next(error ? translateUploadError(error) : undefined)
    );
  };
}
