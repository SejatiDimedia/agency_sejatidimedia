export interface ParsedMarkdownArticle {
  isBilingual: boolean;
  titleId?: string;
  excerptId?: string;
  contentId?: string;
  titleEn?: string;
  excerptEn?: string;
  contentEn?: string;
  tags?: string;
  slug?: string;
  category?: string;
  readTimeMinutes?: number;
}

const FRONTMATTER_REGEX = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const BILINGUAL_EN_MARKER = /^(?:<!--\s*lang\s*:\s*en\s*-->|===\s*LANG\s*:\s*EN\s*===|---\s*lang\s*:\s*en\s*---)$/im;
const BILINGUAL_ID_MARKER = /^(?:<!--\s*lang\s*:\s*id\s*-->|===\s*LANG\s*:\s*ID\s*===|---\s*lang\s*:\s*id\s*---)$/im;
const INLINE_META_KEYS_REGEX = /(?:^|\s)(titleId|excerptId|titleEn|excerptEn|title|excerpt|tags|slug|category|readTimeMinutes)\s*:\s*/g;

function unquote(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function cleanMetaValue(rawVal: string): string {
  const trimmed = rawVal.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(',')
      .map((s) => unquote(s))
      .filter(Boolean)
      .join(', ');
  }
  return unquote(trimmed);
}

function parseKeyValuesFromText(text: string): Record<string, string> {
  const meta: Record<string, string> = {};
  const matches = Array.from(text.matchAll(INLINE_META_KEYS_REGEX));

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    const key = current[1];
    const valStart = (current.index ?? 0) + current[0].length;
    const valEnd = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
    const rawVal = text.slice(valStart, valEnd).trim();
    if (key && rawVal) {
      meta[key] = cleanMetaValue(rawVal);
    }
  }
  return meta;
}

function parseFrontmatter(raw: string): {
  meta: Record<string, string>;
  body: string;
} {
  // Strip outer ```markdown ... ``` fence if user copied the code block wrapper too
  let source = raw.trim();
  const outerFenceMatch = source.match(/^`{3,4}(?:markdown|md)?\r?\n([\s\S]*?)\r?\n`{3,4}$/i);
  if (outerFenceMatch) {
    source = outerFenceMatch[1].trim();
  }

  const match = source.match(FRONTMATTER_REGEX);
  if (match) {
    const meta: Record<string, string> = {};
    const lines = match[1].split(/\r?\n/);

    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx <= 0) continue;
      const key = line.slice(0, colonIdx).trim();
      const rawVal = line.slice(colonIdx + 1).trim();
      if (!key) continue;
      meta[key] = cleanMetaValue(rawVal);
    }

    return {
      meta,
      body: source.slice(match[0].length),
    };
  }

  // Fallback: detect unfenced or single-line collapsed frontmatter (e.g. copied from rendered chat)
  const lines = source.split(/\r?\n/);
  const firstNonEmptyIdx = lines.findIndex((l) => l.trim().length > 0);
  if (firstNonEmptyIdx !== -1) {
    const firstLine = lines[firstNonEmptyIdx].trim();
    if (/^(titleId|title|excerptId|excerpt|tags)\s*:/i.test(firstLine)) {
      // Collect consecutive metadata lines until a blank line or non-metadata line
      let endIdx = firstNonEmptyIdx;
      const metaBlockLines: string[] = [];
      for (let i = firstNonEmptyIdx; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) {
          endIdx = i;
          break;
        }
        if (i === firstNonEmptyIdx || /^(titleId|excerptId|titleEn|excerptEn|title|excerpt|tags|slug|category|readTimeMinutes)\s*:/i.test(line)) {
          metaBlockLines.push(line);
          endIdx = i + 1;
        } else {
          break;
        }
      }

      const meta = parseKeyValuesFromText(metaBlockLines.join('\n'));
      if (Object.keys(meta).length > 0) {
        return {
          meta,
          body: lines.slice(endIdx).join('\n').trim(),
        };
      }
    }
  }

  return { meta: {}, body: source };
}

function extractTitleAndCleanBody(
  sectionText: string,
  explicitTitle?: string,
  fallbackFilename?: string
): { title: string; body: string } {
  const lines = sectionText.trim().split(/\r?\n/);
  let title = explicitTitle?.trim() || '';
  let bodyLines = [...lines];

  // Find first H1 heading (# Title)
  const firstNonEmptyIdx = bodyLines.findIndex((l) => l.trim().length > 0);
  if (firstNonEmptyIdx !== -1) {
    const firstLine = bodyLines[firstNonEmptyIdx].trim();
    const h1Match = firstLine.match(/^#\s+(.+)$/);
    if (h1Match) {
      if (!title) {
        title = h1Match[1].trim();
      }
      // Remove the top H1 so it doesn't duplicate the article's hero H1
      bodyLines.splice(firstNonEmptyIdx, 1);
    }
  }

  if (!title && fallbackFilename) {
    title = fallbackFilename
      .replace(/\.(md|markdown|txt)$/i, '')
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .trim();
  }

  return {
    title,
    body: bodyLines.join('\n').trim(),
  };
}

function extractFallbackExcerpt(body: string, maxLength = 210): string {
  const lines = body.split(/\r?\n/);
  let inCodeBlock = false;
  const paragraphParts: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    if (!trimmed) {
      if (paragraphParts.length > 0) break;
      continue;
    }

    // Skip headings, lists, blockquotes, tables, HTML comments
    if (
      trimmed.startsWith('#') ||
      trimmed.startsWith('>') ||
      trimmed.startsWith('|') ||
      trimmed.startsWith('<!--') ||
      /^[-*+]\s+/.test(trimmed) ||
      /^\d+\.\s+/.test(trimmed)
    ) {
      if (paragraphParts.length > 0) break;
      continue;
    }

    paragraphParts.push(trimmed);
  }

  const raw = paragraphParts
    .join(' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~]/g, '')
    .trim();

  if (raw.length <= maxLength) return raw;
  const sliced = raw.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()}...`;
}

function estimateReadTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function parseMarkdownArticle(
  rawText: string,
  activeLang: 'id' | 'en',
  fallbackFilename?: string
): ParsedMarkdownArticle {
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const { meta, body } = parseFrontmatter(normalized);

  const enMarkerMatch = body.match(BILINGUAL_EN_MARKER);
  const hasBilingualMarker = Boolean(enMarkerMatch);

  const parsedTags = meta.tags || undefined;
  const parsedSlug = meta.slug || undefined;
  const parsedCategory = meta.category || undefined;
  const explicitReadTime = meta.readTimeMinutes ? Number(meta.readTimeMinutes) : undefined;

  if (hasBilingualMarker && enMarkerMatch?.index !== undefined) {
    const rawIdPart = body
      .slice(0, enMarkerMatch.index)
      .replace(BILINGUAL_ID_MARKER, '')
      .trim();
    const rawEnPart = body
      .slice(enMarkerMatch.index + enMarkerMatch[0].length)
      .trim();

    const idExtracted = extractTitleAndCleanBody(
      rawIdPart,
      meta.titleId || meta.title,
      fallbackFilename
    );
    const enExtracted = extractTitleAndCleanBody(
      rawEnPart,
      meta.titleEn,
      undefined
    );

    const excerptId =
      meta.excerptId ||
      meta.excerpt ||
      extractFallbackExcerpt(idExtracted.body);
    const excerptEn =
      meta.excerptEn ||
      extractFallbackExcerpt(enExtracted.body);

    return {
      isBilingual: true,
      titleId: idExtracted.title,
      excerptId,
      contentId: idExtracted.body,
      titleEn: enExtracted.title,
      excerptEn,
      contentEn: enExtracted.body,
      tags: parsedTags,
      slug: parsedSlug,
      category: parsedCategory,
      readTimeMinutes:
        explicitReadTime && Number.isFinite(explicitReadTime)
          ? explicitReadTime
          : estimateReadTime(idExtracted.body || enExtracted.body),
    };
  }

  // Single-language markdown file: map into the currently active editor tab
  const extracted = extractTitleAndCleanBody(
    body,
    activeLang === 'id' ? (meta.titleId || meta.title) : (meta.titleEn || meta.title),
    fallbackFilename
  );
  const excerpt =
    (activeLang === 'id' ? (meta.excerptId || meta.excerpt) : (meta.excerptEn || meta.excerpt)) ||
    extractFallbackExcerpt(extracted.body);

  const readTimeMinutes =
    explicitReadTime && Number.isFinite(explicitReadTime)
      ? explicitReadTime
      : estimateReadTime(extracted.body);

  if (activeLang === 'en') {
    return {
      isBilingual: false,
      titleEn: extracted.title,
      excerptEn: excerpt,
      contentEn: extracted.body,
      tags: parsedTags,
      slug: parsedSlug,
      category: parsedCategory,
      readTimeMinutes,
    };
  }

  return {
    isBilingual: false,
    titleId: extracted.title,
    excerptId: excerpt,
    contentId: extracted.body,
    tags: parsedTags,
    slug: parsedSlug,
    category: parsedCategory,
    readTimeMinutes,
  };
}

export const MARKDOWN_BILINGUAL_TEMPLATE = `---
titleId: Judul Artikel Bahasa Indonesia
excerptId: Ringkasan singkat artikel Bahasa Indonesia (1-2 kalimat).
titleEn: English Article Title
excerptEn: Short English article summary (1-2 sentences).
tags: TypeScript, Backend, Architecture
---

## 1. Pembahasan Utama (Bahasa Indonesia)

Tulis isi artikel Bahasa Indonesia di sini. Anda bisa menggunakan \`inline code\`, daftar poin, tabel, maupun blok kode:

\`\`\`ts
interface Contoh {
  id: string;
  nama: string;
}
\`\`\`

<!-- lang:en -->

## 1. Main Discussion (English Version)

Write the English article content here. You can use \`inline code\`, lists, tables, and code blocks:

\`\`\`ts
interface Example {
  id: string;
  name: string;
}
\`\`\`
`;

export const ARTICLE_WRITING_PROMPT = `Buatkan artikel engineering profesional (bilingual ID & EN) untuk blog SejatiDimedia dengan topik: [ISI TOPIK DI SINI].

ATURAN FORMAT OUTPUT (WAJIB DIPATUHI 100%):
1. Bungkus SELURUH jawaban Anda dalam SATU blok kode 4-backtick (\`\`\`\`markdown ... \`\`\`\`) agar simbol ---, ##, tabel, dan blok kode \`\`\`ts di dalamnya tidak rusak saat di-copy.
2. JANGAN ubah nama key frontmatter (titleId, excerptId, titleEn, excerptEn, tags) dan JANGAN ubah baris pemisah === LANG: EN ===.
3. JANGAN tambahkan teks pengantar atau penutup di luar blok \`\`\`\`markdown.

IKUTI PERSIS KERANGKA TEMPLATE INI:

\`\`\`\`markdown
---
titleId: [Judul teknis Bahasa Indonesia yang kuat]
excerptId: [Ringkasan 1-2 kalimat Bahasa Indonesia yang padat nilai bisnis & teknis]
titleEn: [Compelling technical English title]
excerptEn: [Concise 1-2 sentence English summary]
tags: [3-5 tag dipisah koma, contoh: Architecture, TypeScript, Security]
---

## 1. [Subjudul Pembuka — Konteks Masalah Nyata di Production]

[Buka langsung dengan skenario masalah nyata di production, hindari basa-basi. Gunakan \`inline code\` untuk istilah teknis dan sisipkan minimal 2-3 tautan eksternal terpercaya di luar website (dokumentasi resmi, OWASP, MDN, RFC, atau blog engineering kredibel) dalam format [teks jangkar](https://...).]

## 2. [Subjudul Analisis Teknis & Trade-off]

### [Sub-bagian jika perlu]

| Aspek | Pendekatan A | Pendekatan B |
| :--- | :--- | :--- |
| ... | ... | ... |

## 3. Implementasi Kode Nyata

#### ❌ Anti-Pattern: [Nama Kesalahan Umum]

\`\`\`ts
// Contoh kode yang bermasalah di production
\`\`\`

#### ✅ Best Practice: [Nama Solusi Terstruktur]

\`\`\`ts
// Contoh kode yang aman & siap production
\`\`\`

## 4. Kesimpulan & Langkah Implementasi

[Ringkasan praktis dan checklist langkah penerapan.]

=== LANG: EN ===

## 1. [Opening Heading — Real Production Context]

[Write the full English version with matching technical depth, \`inline code\`, external reference links [anchor text](https://...), comparison table, #### ❌ Anti-Pattern / #### ✅ Best Practice code blocks, and practical action steps.]
\`\`\`\``;
