import { z } from "zod";

// Textos editables del inicio de Zertoo Eats. Un texto vacío se guarda como
// null y la app usa el suyo de fábrica.
const text = z
  .string()
  .trim()
  .max(40)
  .nullable()
  .optional()
  .transform((v) => v || null);

export const homeTextSchema = z.object({
  titleEs: text,
  subtitleEs: text,
  titleEn: text,
  subtitleEn: text,
});

export type HomeTextInput = z.infer<typeof homeTextSchema>;
