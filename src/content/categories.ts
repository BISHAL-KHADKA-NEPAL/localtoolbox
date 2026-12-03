/**
 * Category definitions — single source of truth for all 12 categories.
 * Each category has a slug (URL-safe), display title, description, and icon name.
 * Tool counts will be rebalanced later; this is the canonical list.
 */

export interface Category {
  slug: string;
  title: string;
  description: string;
  icon: string; // Lucide icon name or custom SVG identifier
  order: number; // Display order in navigation
}

export const categories: readonly Category[] = [
  {
    slug: 'images',
    title: 'Images',
    description: 'Compress, resize, convert, crop, and edit images locally.',
    icon: 'image',
    order: 1,
  },
  {
    slug: 'pdfs',
    title: 'PDFs',
    description: 'Merge, split, compress, convert, and manipulate PDF files.',
    icon: 'file-text',
    order: 2,
  },
  {
    slug: 'developer',
    title: 'Developer',
    description: 'Format, lint, minify, convert, and analyze code.',
    icon: 'code',
    order: 3,
  },
  {
    slug: 'data',
    title: 'Data',
    description: 'Convert, query, validate, and transform data formats.',
    icon: 'database',
    order: 4,
  },
  {
    slug: 'text',
    title: 'Text',
    description: 'Encode, decode, hash, generate, diff, and process text.',
    icon: 'type',
    order: 5,
  },
  {
    slug: 'design',
    title: 'Design',
    description: 'Generate colors, gradients, placeholders, palettes, and assets.',
    icon: 'palette',
    order: 6,
  },
  {
    slug: 'media',
    title: 'Media',
    description: 'Extract audio, trim video, convert media formats.',
    icon: 'film',
    order: 7,
  },
  {
    slug: 'security',
    title: 'Security',
    description: 'Generate passwords, hash files, verify signatures, encrypt.',
    icon: 'shield',
    order: 8,
  },
  {
    slug: 'business',
    title: 'Business',
    description: 'Invoices, reports, charts, spreadsheets, and documents.',
    icon: 'briefcase',
    order: 9,
  },
  {
    slug: 'social',
    title: 'Social Media',
    description: 'Generate Open Graph images, QR codes, social cards, captions.',
    icon: 'share-2',
    order: 10,
  },
  {
    slug: 'converters',
    title: 'Converters',
    description: 'Unit, currency, color, format, and encoding converters.',
    icon: 'rotate-cw',
    order: 11,
  },
  {
    slug: 'calculators',
    title: 'Calculators',
    description: 'Math, finance, date, percentage, and specialty calculators.',
    icon: 'calculator',
    order: 12,
  },
] as const;

// Type-safe slug union for use in tool meta
export type CategorySlug = (typeof categories)[number]['slug'];

// Helper to get category by slug
export function getCategory(slug: string): Category | undefined {
  return categories.find((c) => c.slug === slug);
}

// Helper to validate a slug
export function isValidCategory(slug: string): slug is CategorySlug {
  return categories.some((c) => c.slug === slug);
}