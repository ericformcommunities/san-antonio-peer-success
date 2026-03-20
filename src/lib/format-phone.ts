/**
 * Normalizes any US phone number string into a consistent display format.
 *
 * Input examples:  "7139424100", "713-942-4100", "(713) 942-4100", "1-713-942-4100"
 * Output:          "(713) 942-4100"
 *
 * Non-US or invalid numbers are returned as-is (trimmed).
 */
export function formatPhone(raw: string): string {
  if (!raw) return "";

  // Strip everything except digits
  const digits = raw.replace(/\D/g, "");

  // Handle 11-digit US numbers starting with 1
  if (digits.length === 11 && digits.startsWith("1")) {
    const area = digits.slice(1, 4);
    const prefix = digits.slice(4, 7);
    const line = digits.slice(7);
    return `(${area}) ${prefix}-${line}`;
  }

  // Handle standard 10-digit US numbers
  if (digits.length === 10) {
    const area = digits.slice(0, 3);
    const prefix = digits.slice(3, 6);
    const line = digits.slice(6);
    return `(${area}) ${prefix}-${line}`;
  }

  // Fallback: return trimmed original
  return raw.trim();
}

/**
 * Returns a clean tel: href from any phone format.
 * Strips to digits only, prepends +1 for US numbers.
 */
export function phoneHref(raw: string): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `tel:+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `tel:+${digits}`;
  return `tel:${digits}`;
}
