import { z } from "zod";

export const SignInSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
  /** Off: the session ends with the browser instead of lasting. */
  rememberMe: z.boolean(),
});
export type SignInValues = z.infer<typeof SignInSchema>;

export const SignUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80, "Use at most 80 characters"),
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters"),
});
export type SignUpValues = z.infer<typeof SignUpSchema>;

export const ForgotPasswordSchema = z.object({
  email: z.email("Enter a valid email address"),
});
export type ForgotPasswordValues = z.infer<typeof ForgotPasswordSchema>;

export const ResetPasswordSchema = z
  .object({
    password: z.string().min(8, "Use at least 8 characters").max(128, "Use at most 128 characters"),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "The passwords do not match",
    path: ["confirmPassword"],
  });
export type ResetPasswordValues = z.infer<typeof ResetPasswordSchema>;

/** The second sign-in step: a 6-digit code from the app, or a backup code (DATA-09). */
export const SecondFactorSchema = z
  .object({
    method: z.enum(["totp", "backup"]),
    code: z.string().trim().min(1, "Enter the code"),
    trustDevice: z.boolean(),
  })
  .refine((values) => values.method === "backup" || /^\d{6}$/.test(values.code), {
    message: "Enter the 6-digit code from your app",
    path: ["code"],
  });
export type SecondFactorValues = z.infer<typeof SecondFactorSchema>;
