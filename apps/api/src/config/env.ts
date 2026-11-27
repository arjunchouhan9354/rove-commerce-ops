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

  UPLOAD_DIR: z.string().default("uploads"),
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
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  - ${issue.path.join(".")}: ${issue.message}`
    );
    throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);
  }
  return result.data;
}
