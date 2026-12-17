/** Ticket options + limits shared by the portal form (browser) and server actions. */

export const TICKET_BUCKET = 'ticket-files'

export const MAX_FILES = 5
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_LINKS = 5

/** What kind of help the client needs — drives the hint shown in the form. */
export const REQUEST_TYPES = [
  {
    value: 'Bug / Error',
    hint: 'Kya error aaya, kis page par aur kya karne par? Error ka screenshot zaroor lagayein.',
  },
  {
    value: 'Kuch kaam nahi kar raha',
    hint: 'Kaunsa button / form / page kaam nahi kar raha? Pehle kaisa chalta tha, ab kya ho raha hai?',
  },
  {
    value: 'Naya feature chahiye',
    hint: 'Kaunsa feature chahiye aur usse aapka kaunsa kaam aasaan hoga? Koi example website / app ho to link dein.',
  },
  {
    value: 'Feature hatana / badalna',
    hint: 'Kaunsa feature hatana ya badalna hai, aur badal kar kaisa chahiye?',
  },
  {
    value: 'Content / design update',
    hint: 'Kaunse page par kya text, photo, price ya design badalna hai? Nayi photos / files attach karein.',
  },
  {
    value: 'Nayi service chahiye',
    hint: 'Kaunsi service chahiye (niche select karein) aur aapka goal kya hai?',
  },
  {
    value: 'General sawal',
    hint: 'Apna sawal poori detail ke saath likhein.',
  },
] as const

export const ACCEPTED_FILES = 'image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip'

export interface TicketAttachment {
  path: string
  name: string
  size: number
  type: string
  /** Short-lived signed download link, added when tickets are read */
  url?: string
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
