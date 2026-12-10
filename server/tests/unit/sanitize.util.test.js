import { describe, expect, it } from 'vitest';
import { sanitizeUserText } from '../../src/utils/sanitize.js';

describe('utils/sanitize.js', () => {
  it('returns empty string for non-string inputs', () => {
    expect(sanitizeUserText(null)).toBe('');
    expect(sanitizeUserText(undefined)).toBe('');
    expect(sanitizeUserText(12345)).toBe('');
    expect(sanitizeUserText({})).toBe('');
  });

  it('strips <script>, <style>, and arbitrary HTML tags while preserving safe text', () => {
    const dirty = '  <script>alert("xss")</script><style>body{display:none}</style><b>Liftoff!</b>  ';
    expect(sanitizeUserText(dirty)).toBe('Liftoff!');
  });

  it('removes inline event handlers and dangerous URI schemes', () => {
    const payload = '<img src="x" onerror="alert(1)" /> Check javascript:alert(1) and data:text/html';
    const cleaned = sanitizeUserText(payload);

    expect(cleaned).not.toMatch(/<img/i);
    expect(cleaned).not.toMatch(/onerror=/i);
    expect(cleaned).not.toMatch(/javascript\s*:/i);
    expect(cleaned).not.toMatch(/data\s*:/i);
    expect(cleaned).toContain('Check');
  });

  it('preserves normal astronomy text and punctuation', () => {
    const text = 'Kp=6.33 geomagnetic storm visible at 69.65°N — clear skies!';
    expect(sanitizeUserText(text)).toBe(text);
  });
});
