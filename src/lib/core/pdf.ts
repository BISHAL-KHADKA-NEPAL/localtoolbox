/**
 * Shared pdf-lib helpers for the PDF tool workers.
 * pdf-lib is plain JS (no WASM) — CSP-safe under script-src 'self'.
 */

import { PDFDocument } from 'pdf-lib';

/** Classify a pdf-lib load/parse failure into a user-facing reason.
 *  `action` tailors the encrypted message to the tool ("merged", "extracted", …). */
export function classifyPdfError(err: unknown, action = 'processed'): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/encrypt/i.test(msg)) return `Encrypted PDF — password-protected files cannot be ${action}`;
  return 'Not a valid PDF file (corrupt or wrong format)';
}

/**
 * Load a PDF tolerantly: the parser reads the structure even for encrypted
 * docs; callers must then check `doc.isEncrypted` explicitly.
 */
export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
}

/** Throw a clear error when the loaded document is encrypted */
export function assertNotEncrypted(doc: PDFDocument, fileName: string): void {
  if (doc.isEncrypted) {
    throw new Error(`${fileName} is encrypted — password-protected PDFs cannot be processed`);
  }
}