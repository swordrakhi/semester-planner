/**
 * Largest syllabus PDF the app accepts. Vercel rejects request bodies over 4.5 MB
 * before they reach the app, so deployed builds take smaller files than local ones.
 * NEXT_PUBLIC_VERCEL_ENV is set by Vercel at build time and inlined for the browser too.
 */
export const MAX_PDF_BYTES = (process.env.NEXT_PUBLIC_VERCEL_ENV ? 4 : 20) * 1024 * 1024;

export const MAX_PDF_LABEL = `${MAX_PDF_BYTES / (1024 * 1024)} MB`;

export function pdfTooLargeMessage(): string {
  return `That PDF is over ${MAX_PDF_LABEL}. Try pasting the schedule text instead.`;
}
