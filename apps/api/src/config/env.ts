import { z } from "zod";

/** Every environment variable the API reads. The app refuses to start if one is missing or invalid. */
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, "must be a postgres:// or postgresql:// URL"),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    ),

  // Auth
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, "must be at least 32 characters (use a long random string)"),
  ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  // Rate limits (requests per 15 minutes per IP; login counts failed attempts per IP + email)
  API_RATE_LIMIT: z.coerce.number().int().positive().default(300),
  LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),

  // File storage: "local" (a folder on this server) or "s3" (Neon Object Storage / any S3-compatible service)
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  UPLOAD_DIR: z.string().default("uploads"),
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_PUBLIC_BUCKET: z.string().default("rove-products"),
  S3_PRIVATE_BUCKET: z.string().default("rove-attachments"),
  /** Base URL for public files. Default: <S3_ENDPOINT>/<S3_PUBLIC_BUCKET> */
  S3_PUBLIC_BASE_URL: z.url().optional(),

  // Background jobs. With REDIS_URL they run on BullMQ (Redis): they survive restarts and can
  // run on several machines. Without it (local development) a small in-process queue runs them.
  REDIS_URL: z.url().optional(),
  /** Run the job worker inside this API process (the free hosting plan has one process). */
  RUN_WORKER: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
});

const envWithStorageCheck = envSchema.superRefine((env, ctx) => {
  // Production must not run jobs in memory: they would be lost on every restart.
  if (env.NODE_ENV === "production" && !env.REDIS_URL) {
    ctx.addIssue({
      code: "custom",
      path: ["REDIS_URL"],
      message: "is required in production (background jobs need Redis)",
    });
  }
  // With s3 storage, its connection settings become required.
  if (env.STORAGE_DRIVER !== "s3") return;
  for (const key of [
    "S3_ENDPOINT",
    "S3_REGION",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
  ] as const) {
    if (!env[key]) {
      ctx.addIssue({
        code: "custom",
        path: [key],
        message: "is required when STORAGE_DRIVER=s3",
      });
    }
  }
});

export type Env = z.infer<typeof envSchema>;

/** The settings the Express app itself needs (tests build this directly). */
export type AppEnv = Pick<
  Env,
  | "NODE_ENV"
  | "CORS_ORIGINS"
  | "JWT_ACCESS_SECRET"
  | "ACCESS_TOKEN_TTL_MINUTES"
  | "REFRESH_TOKEN_TTL_DAYS"
  | "API_RATE_LIMIT"
  | "LOGIN_RATE_LIMIT"
>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envWithStorageCheck.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  - ${issue.path.join(".")}: ${issue.message}`
    );
    throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
  }
  return result.data;
}
