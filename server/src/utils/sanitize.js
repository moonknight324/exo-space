/**
 * Strips HTML/script tags, inline event handlers, and dangerous URI schemes
 * from user-generated text before persistence.
 */
export function sanitizeUserText(input) {
  if (typeof input !== 'string') return '';

  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\b(?:javascript|vbscript|data)\s*:/gi, '')
    .replace(/\bon[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .trim();
}
