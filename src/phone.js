// "06 84 63 15 14" → "+33684631514" ; les numéros déjà internationaux sont gardés.
export function toE164(raw) {
  const s = String(raw).trim();
  const digits = s.replace(/\D/g, "");
  if (s.startsWith("+")) return `+${digits}`;
  if (digits.startsWith("00")) return `+${digits.slice(2)}`;
  if (digits.length === 10 && digits.startsWith("0")) return `+33${digits.slice(1)}`;
  return digits;
}

// Affichage lisible : "+33684631514" → "06 84 63 15 14"
export function formatPhone(raw) {
  const e164 = toE164(raw);
  if (e164.startsWith("+33") && e164.length === 12) {
    return `0${e164.slice(3)}`.replace(/(\d{2})(?=\d)/g, "$1 ");
  }
  return String(raw);
}
