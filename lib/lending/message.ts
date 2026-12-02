import { formatDay } from "./overdue";

type Contact = { name: string; phone: string | null; email: string | null };

export function reminderText(borrower: Contact, title: string, dueAt: Date | null, library: string): string {
  const first = borrower.name.trim().split(/\s+/)[0] || borrower.name;
  const due = dueAt ? ` It was due back on ${formatDay(dueAt)}.` : "";
  return `Hi ${first}, hope you're enjoying "${title}"!${due} When you've finished, could you return it to ${library}? Thank you!`;
}

/**
 * A link the owner taps to send the reminder themselves: WhatsApp when there's a phone number, else email.
 * shortcut: wa.me needs the number in international form; a local number (e.g. 077…) won't open the right chat.
 */
export function borrowerMessageLink(borrower: Contact, title: string, dueAt: Date | null, library: string): string | null {
  const text = reminderText(borrower, title, dueAt, library);
  const digits = borrower.phone?.replace(/\D/g, "") ?? "";
  if (digits.length >= 6) return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  if (borrower.email) {
    const subject = encodeURIComponent(`"${title}" from ${library}`);
    return `mailto:${borrower.email}?subject=${subject}&body=${encodeURIComponent(text)}`;
  }
  return null;
}
