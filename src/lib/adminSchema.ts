/** Field definitions for the admin panel forms — plain data, safe to import anywhere. */

/**
 * Read-only types (never sent back on save):
 *   'files'  uploaded attachments · 'thread' ticket conversation + reply box · 'info' list of lines
 * 'telegram' = text field with a "find chat id from the bot" helper
 * 'date' = date picker · 'remind' = "send payment reminder now" button (read-only)
 */
export type FieldType =
  | 'text' | 'textarea' | 'lines' | 'json' | 'number' | 'image'
  | 'files' | 'thread' | 'info' | 'telegram' | 'date' | 'remind'

export const readOnlyTypes: FieldType[] = ['files', 'thread', 'info', 'remind']

export interface Field {
  key: string
  label: string
  type: FieldType
  hint?: string
  /** When set, this field edits parent[subKey] inside a jsonb column instead of a top-level column */
  parent?: string
  subKey?: string
  /** Image fields: offer to remove the plain background + trim empty space on upload (logos) */
  transparent?: boolean
}

export interface Collection {
  table: string
  title: string
  labelField: string
  fields: Field[]
  /** PostgREST order clause for the admin list (default: sort.asc.nullslast) */
  order?: string
  /** Hide the "Add" button (rows created elsewhere, e.g. tickets by clients) */
  noCreate?: boolean
}

const sort: Field = { key: 'sort', label: 'Order (chhota number pehle)', type: 'number' }

export const collections: Collection[] = [
  {
    table: 'mbjare_services',
    title: 'Services',
    labelField: 'title',
    fields: [
      sort,
      { key: 'slug', label: 'Slug (URL)', type: 'text', hint: 'e.g. website-development' },
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'subtitle', label: 'Subtitle', type: 'text' },
      { key: 'desc', label: 'Description', type: 'textarea' },
      { key: 'icon', label: 'Icon', type: 'text', hint: 'Globe, Workflow, Share2, Palette, MapPin, TrendingUp, Smartphone…' },
      { key: 'features', label: 'Features (ek line = ek feature)', type: 'lines' },
      { key: 'price', label: 'Price', type: 'text' },
      { key: 'timeline', label: 'Timeline', type: 'text' },
      { key: 'badge', label: 'Badge (optional: AI / POPULAR / NEW)', type: 'text' },
      { key: 'related', label: 'Related service slugs (ek line = ek slug)', type: 'lines' },
      { key: 'image', label: 'Image (optional — service page pe dikhegi)', type: 'image' },
    ],
  },
  {
    table: 'mbjare_packages',
    title: 'Packages',
    labelField: 'name',
    fields: [
      sort,
      { key: 'slug', label: 'Slug', type: 'text' },
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'tagline', label: 'Tagline', type: 'text' },
      { key: 'forWho', label: 'For who', type: 'textarea' },
      { key: 'icon', label: 'Icon', type: 'text', hint: 'Rocket, Sparkles, Store, Trophy, Zap…' },
      { key: 'includes', label: 'Includes (ek line = ek item)', type: 'lines' },
      { key: 'outcome', label: 'Outcome line', type: 'textarea' },
      { key: 'price', label: 'Price', type: 'text' },
      { key: 'priceNote', label: 'Price note (optional)', type: 'text' },
      { key: 'timeline', label: 'Timeline', type: 'text' },
      { key: 'badge', label: 'Badge (optional: FLAGSHIP / AI / NEW BUSINESS)', type: 'text' },
      { key: 'proof_client', parent: 'proof', subKey: 'client', label: 'Proof — client ka naam', type: 'text' },
      { key: 'proof_url', parent: 'proof', subKey: 'url', label: 'Proof — live site URL', type: 'text' },
      { key: 'proof_image', parent: 'proof', subKey: 'image', label: 'Proof — screenshot', type: 'image' },
      { key: 'proof_note', parent: 'proof', subKey: 'note', label: 'Proof — ek line note', type: 'text' },
      { key: 'services', label: 'Bundled service slugs (ek line = ek slug)', type: 'lines' },
    ],
  },
  {
    table: 'mbjare_projects',
    title: 'Portfolio',
    labelField: 'title',
    fields: [
      sort,
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'url', label: 'Live URL', type: 'text' },
      { key: 'category', label: 'Category', type: 'text', hint: 'Websites / Branding / Social & Ads / Automation' },
      { key: 'desc', label: 'Description', type: 'textarea' },
      { key: 'deliverables', label: 'Deliverables (ek line = ek item)', type: 'lines' },
      { key: 'tags', label: 'Tags (ek line = ek tag)', type: 'lines' },
      { key: 'year', label: 'Year', type: 'text' },
      { key: 'image', label: 'Screenshot (upload ya /projects/name.png path)', type: 'image' },
    ],
  },
  {
    table: 'mbjare_logos',
    title: 'Client Logos',
    labelField: 'name',
    fields: [
      sort,
      { key: 'name', label: 'Client / brand ka naam', type: 'text' },
      { key: 'url', label: 'Website URL (optional — logo pe click)', type: 'text' },
      { key: 'logo', label: 'Logo (background apne-aap hat jayega)', type: 'image', transparent: true },
    ],
  },
  {
    table: 'mbjare_testimonials',
    title: 'Testimonials',
    labelField: 'name',
    fields: [
      sort,
      { key: 'name', label: 'Client name', type: 'text' },
      { key: 'role', label: 'Role / project', type: 'text' },
      { key: 'msg', label: 'Message', type: 'textarea' },
      { key: 'rating', label: 'Rating (1–5)', type: 'number' },
    ],
  },
  {
    table: 'mbjare_faqs',
    title: 'FAQs',
    labelField: 'q',
    fields: [
      sort,
      { key: 'q', label: 'Question', type: 'text' },
      { key: 'a', label: 'Answer', type: 'textarea' },
    ],
  },
  {
    table: 'mbjare_clients',
    title: 'Clients',
    labelField: 'name',
    fields: [
      sort,
      { key: 'name', label: 'Client ka naam', type: 'text' },
      { key: 'company', label: 'Company (optional)', type: 'text' },
      { key: 'email', label: 'Login email', type: 'text' },
      { key: 'password', label: 'Login password', type: 'text', hint: 'client ko yahi email + password dena' },
      { key: 'active', label: 'Active? (true / false)', type: 'text', hint: 'false = login band' },
      { key: 'phone', label: 'Phone / WhatsApp', type: 'text' },
      {
        key: 'telegram_chat_id',
        label: 'Telegram chat ID (alerts ke liye)',
        type: 'telegram',
        hint: 'client bot ko /start bheje, phir "Bot se ID lao"',
      },
      { key: 'due_amount', label: 'Due payment (₹)', type: 'number', hint: '0 = koi baaki nahi' },
      { key: 'due_date', label: 'Due date', type: 'date' },
      {
        key: 'due_reminders',
        label: 'Telegram reminder? (true / false)',
        type: 'text',
        hint: 'khali / true = on · false = band',
      },
      { key: 'due_note', label: 'Payment kis cheez ka hai', type: 'textarea', hint: 'e.g. Website AMC 2027 — UPI: …' },
      { key: 'remind_now', label: 'Payment reminder', type: 'remind' },
      { key: 'ticket_summary', label: 'Is client ke tickets', type: 'info' },
    ],
  },
  {
    table: 'mbjare_tickets',
    title: 'Tickets',
    labelField: 'subject',
    order: 'created_at.desc',
    noCreate: true,
    fields: [
      { key: 'status', label: 'Status (Open / In Progress / Resolved)', type: 'text' },
      { key: 'assigned_to', label: 'Assigned to (team member ka naam)', type: 'text' },
      { key: 'resolution', label: 'Resolution note (resolve karne pe likhein)', type: 'textarea' },
      { key: 'priority', label: 'Priority (Low / Medium / High)', type: 'text' },
      { key: 'client_name', label: 'Client', type: 'text' },
      { key: 'request_type', label: 'Type (Bug / Feature / Content…)', type: 'text' },
      { key: 'project', label: 'Project (website / app)', type: 'text' },
      { key: 'category', label: 'Service', type: 'text' },
      { key: 'subject', label: 'Subject', type: 'text' },
      { key: 'description', label: 'Description', type: 'textarea' },
      { key: 'links', label: 'Links (client ne diye)', type: 'lines' },
      { key: 'attachments', label: 'Attachments (client ne upload kiye)', type: 'files' },
      { key: 'comments', label: 'Baatcheet (client ko Telegram alert jayega)', type: 'thread' },
    ],
  },
]

export const tableWhitelist = collections.map((c) => c.table)
