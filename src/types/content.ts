import type { TicketAttachment } from '@/lib/tickets'

export interface Service {
  slug: string
  icon: string
  title: string
  subtitle: string
  desc: string
  image: string
  features: string[]
  price: string
  timeline: string
  badge?: 'NEW' | 'AI' | 'POPULAR'
  /** Slugs of services that pair naturally with this one */
  related?: string[]
}

export interface GrowthPackage {
  slug: string
  icon: string
  name: string
  tagline: string
  /** Who this package is designed for */
  forWho: string
  includes: string[]
  /** The business outcome the client actually buys */
  outcome: string
  price: string
  priceNote?: string
  timeline: string
  badge?: string
  /** Live client project that proves this package works */
  proof: { client: string; url: string; image?: string; note: string }
  /** Slugs of the individual services bundled inside */
  services: string[]
}

export interface Client {
  id: string
  name: string
  company: string
  email: string
  active: boolean
  phone?: string | null
  telegram_chat_id?: string | null
  /** ₹ payment still due from this client (0 = nothing due) */
  due_amount?: number | null
  due_date?: string | null
  due_note?: string | null
}

/** One message on a ticket — from the client or the Mbjare team. */
export interface TicketComment {
  id: string
  ticket_id: string
  author: 'client' | 'admin'
  author_name: string
  body: string
  created_at: string
}

export interface Ticket {
  id: string
  ticket_no: number
  client_id: string
  client_name: string
  subject: string
  category: string
  /** Bug / feature / content change … (see REQUEST_TYPES) */
  request_type: string
  /** Which website / web app / software the ticket is about */
  project: string
  links: string[]
  attachments: TicketAttachment[]
  /** Conversation, oldest first (loaded with the ticket) */
  comments?: TicketComment[]
  priority: 'Low' | 'Medium' | 'High'
  description: string
  status: 'Open' | 'In Progress' | 'Resolved'
  assigned_to: string
  resolution: string
  created_at: string
  updated_at: string
}

export interface Project {
  title: string
  url?: string
  category: 'Websites' | 'Branding' | 'Social & Ads' | 'Automation'
  desc: string
  deliverables: string[]
  tags: string[]
  year: string
  /** Screenshot of the live site, served from /public (e.g. /projects/name.png) */
  image?: string
}

export interface ClientLogo {
  name: string
  /** Logo image URL (upload from /admin). Without it the name is shown as text. */
  logo?: string | null
  url?: string | null
}

export interface Testimonial {
  name: string
  role: string
  msg: string
  rating: number
}

export interface Stat {
  value: number
  suffix: string
  label: string
}
