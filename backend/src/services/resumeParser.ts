import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import {
  FormatError,
  InvalidPDFException,
  PasswordException,
  PDFParse,
} from 'pdf-parse';

export interface CandidateProfile {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  targetRole: string | null;
  education: string[];
  technicalSkills: string[];
  programmingLanguages: string[];
  frameworksTools: string[];
  experience: string[];
  internships: string[];
  projects: string[];
  certifications: string[];
  achievements: string[];
  keywords: string[];
}

const KNOWN_LANGUAGES = [
  'typescript', 'javascript', 'python', 'java', 'c++', 'c#', 'go', 'golang', 'rust',
  'sql', 'php', 'ruby', 'swift', 'kotlin', 'scala', 'r', 'bash', 'shell', 'html', 'css',
];

const KNOWN_FRAMEWORKS_TOOLS = [
  'react', 'next.js', 'nextjs', 'vue', 'angular', 'node.js', 'nodejs', 'express', 'nestjs',
  'django', 'flask', 'fastapi', 'spring boot', 'spring', 'tailwind', 'prisma', 'postgresql',
  'postgres', 'mysql', 'mongodb', 'redis', 'sqlite', 'docker', 'kubernetes', 'aws', 'gcp',
  'azure', 'git', 'github', 'linux', 'graphql', 'rest api', 'vite', 'webpack', 'jest',
  'cypress', 'playwright', 'terraform', 'ci/cd', 'pytorch', 'tensorflow', 'pandas', 'numpy',
  'scikit-learn', 'figma', 'jira', 'postman', 'firebase', 'supabase',
];

const KNOWN_TECH_TERMS = [
  'machine learning', 'deep learning', 'data structures', 'algorithms', 'system design',
  'distributed systems', 'microservices', 'cloud computing', 'full stack', 'full-stack',
  'frontend', 'backend', 'devops', 'data science', 'data engineering', 'nlp', 'ai',
  'computer vision', 'mobile development', 'api design', 'database design', 'testing',
  'agile', 'ci/cd', 'security', 'performance optimization', 'saas', 'fintech', 'ecommerce',
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findTerms(lowerText: string, dictionary: string[]): string[] {
  const found: string[] = [];
  for (const term of dictionary) {
    const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(term)}([^a-z0-9]|$)`, 'i');
    if (pattern.test(lowerText)) {
      found.push(term);
    }
  }
  return Array.from(new Set(found));
}

function extractSections(text: string): Record<string, string[]> {
  const headingMap: Record<string, RegExp> = {
    education: /^(education|academic background|academics)\b/i,
    skills: /^(skills|technical skills|core competencies|tech stack)\b/i,
    experience: /^(experience|work experience|professional experience|employment)\b/i,
    internships: /^(internships?|industrial training)\b/i,
    projects: /^(projects|personal projects|academic projects|selected projects)\b/i,
    certifications: /^(certifications?|certificates|licenses)\b/i,
    achievements: /^(achievements|honors|awards|accomplishments)\b/i,
  };

  const buckets: Record<string, string[]> = {
    education: [],
    skills: [],
    experience: [],
    internships: [],
    projects: [],
    certifications: [],
    achievements: [],
  };

  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let current: string | null = null;
  for (const line of lines) {
    const isShortHeading = line.length <= 42;
    if (isShortHeading) {
      let matchedSection: string | null = null;
      for (const [key, re] of Object.entries(headingMap)) {
        if (re.test(line.replace(/[:\-–—]+$/, '').trim())) {
          matchedSection = key;
          break;
        }
      }
      if (matchedSection) {
        current = matchedSection;
        continue;
      }
    }
    if (current) {
      const cleaned = line.replace(/^[•\-*▪●]\s*/, '').trim();
      if (cleaned.length > 2) {
        buckets[current].push(cleaned);
      }
    }
  }

  return buckets;
}

export async function extractTextFromResumeFile(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  const buffer = fs.readFileSync(filePath);

  if (buffer.length === 0) {
    throw new Error('The uploaded file is empty.');
  }

  if (ext === '.pdf') {
    const parser = new PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      const text = (result?.text ?? '').trim();
      if (!text) {
        throw new Error(
          'No selectable text found in this PDF. It may be empty or a scanned image PDF.'
        );
      }
      return text;
    } catch (err) {
      if (err instanceof PasswordException) {
        throw new Error('This PDF is password-protected or encrypted. Upload an unlocked PDF.');
      }
      if (err instanceof InvalidPDFException || err instanceof FormatError) {
        throw new Error('This PDF file is invalid or corrupted.');
      }
      throw err instanceof Error
        ? err
        : new Error('Unable to extract text from this PDF file.');
    } finally {
      await parser.destroy().catch(() => null);
    }
  }

  if (ext === '.docx') {
    try {
      const parsed = await mammoth.extractRawText({ buffer });
      const text = (parsed.value ?? '').trim();
      if (!text) {
        throw new Error('No readable text found in this DOCX file.');
      }
      return text;
    } catch (err) {
      if (err instanceof Error && err.message.includes('No readable text')) {
        throw err;
      }
      throw new Error(
        `Invalid or unreadable DOCX file: ${err instanceof Error ? err.message : 'parse failed'}`
      );
    }
  }

  throw new Error(`Unsupported resume file extension "${ext}". Only PDF and DOCX are supported.`);
}

/**
 * Deterministically extracts a grounded CandidateProfile from actual resume text.
 * Never fabricates qualifications, experience, or contact details.
 */
export function parseCandidateProfile(rawText: string, fallbackName?: string | null): CandidateProfile {
  const text = rawText.replace(/\u0000/g, '').trim();
  const lower = text.toLowerCase();
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const emailMatch = text.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  const phoneMatch = text.match(/(?:\+?\d[\d\s\-()]{8,16}\d)/);

  // First non-email, non-URL short line is usually the candidate's name
  const guessedName =
    lines.find(
      (l) =>
        l.length >= 3 &&
        l.length <= 50 &&
        !l.includes('@') &&
        !/https?:\/\//i.test(l) &&
        !/resume|curriculum vitae|cv/i.test(l)
    ) ??
    fallbackName ??
    null;

  const sections = extractSections(text);
  const programmingLanguages = findTerms(lower, KNOWN_LANGUAGES);
  const frameworksTools = findTerms(lower, KNOWN_FRAMEWORKS_TOOLS);
  const technicalSkills = findTerms(lower, KNOWN_TECH_TERMS);

  // Split internships out of experience lines when labeled as intern
  const expLines = sections.experience.slice(0, 12);
  const internFromExp = expLines.filter((l) => /\bintern(ship)?\b/i.test(l));
  const pureExp = expLines.filter((l) => !/\bintern(ship)?\b/i.test(l));
  const internships = Array.from(new Set([...sections.internships, ...internFromExp])).slice(0, 10);

  const keywords = Array.from(
    new Set([...programmingLanguages, ...frameworksTools, ...technicalSkills])
  ).slice(0, 40);

  return {
    fullName: guessedName,
    email: emailMatch ? emailMatch[0].toLowerCase() : null,
    phone: phoneMatch ? phoneMatch[0].trim() : null,
    location: null, // Only fill if explicitly edited by user to avoid false guesses
    targetRole: null,
    education: sections.education.slice(0, 8),
    technicalSkills,
    programmingLanguages,
    frameworksTools,
    experience: pureExp.slice(0, 12),
    internships,
    projects: sections.projects.slice(0, 10),
    certifications: sections.certifications.slice(0, 8),
    achievements: sections.achievements.slice(0, 8),
    keywords,
  };
}
