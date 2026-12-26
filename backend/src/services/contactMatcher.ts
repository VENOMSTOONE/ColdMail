import type { CandidateProfile } from './resumeParser.js';

export interface MatchableContact {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  title: string | null;
  department: string | null;
  industry: string | null;
  notes: string | null;
  company: {
    id: string;
    name: string;
    industry: string | null;
    notes: string | null;
  } | null;
}

export interface MatchBreakdown {
  hiringResponsibility: number; // 0-30
  roleRelevance: number; // 0-25
  skillAlignment: number; // 0-20
  experienceAlignment: number; // 0-15
  industryRelevance: number; // 0-10
}

export interface MatchResult {
  contactId: string;
  score: number;
  category: 'STRONG' | 'GOOD' | 'MODERATE' | 'WEAK';
  reasons: string[];
  matchedSkills: string[];
  uncertainties: string[];
  breakdown: MatchBreakdown;
}

const HIRING_STRONG_RE =
  /\b(technical recruiter|talent acquisition|recruiter|recruiting|hiring manager|staffing|head of talent|people partner|hrbp|hr manager|human resources|campus recruiter|university recruiter)\b/i;

const HIRING_MODERATE_RE =
  /\b(hr|people ops|people operations|talent|founder|co-founder|cto|vp engineering|engineering manager|director of engineering|head of engineering|tech lead)\b/i;

const NON_HIRING_RE =
  /\b(accountant|finance|sales rep|account executive|legal counsel|customer support|receptionist|marketing intern|office admin)\b/i;

const TECH_ROLE_RE =
  /\b(engineering|engineer|developer|software|tech|technical|data|ml|ai|product|devops|cloud|frontend|backend|fullstack|full-stack|it|platform)\b/i;

const JUNIOR_RECRUITER_RE = /\b(campus|university|early careers?|intern|graduate|entry)\b/i;

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function categorize(score: number): 'STRONG' | 'GOOD' | 'MODERATE' | 'WEAK' {
  if (score >= 70) return 'STRONG';
  if (score >= 50) return 'GOOD';
  if (score >= 30) return 'MODERATE';
  return 'WEAK';
}

export function isValidContactEmail(email: string): boolean {
  return emailRegex.test(email.trim());
}

/**
 * Explainable, deterministic 0–100 matching engine.
 * Never fabricates hiring intent or inflates scores.
 */
export function scoreContactAgainstProfile(
  contact: MatchableContact,
  profile: CandidateProfile
): MatchResult {
  const designation = (contact.title ?? '').trim();
  const department = (contact.department ?? '').trim();
  const companyName = (contact.company?.name ?? '').trim();
  const industry = (contact.industry ?? contact.company?.industry ?? '').trim();
  const contactText = `${designation} ${department} ${industry} ${companyName} ${contact.notes ?? ''} ${contact.company?.notes ?? ''}`.toLowerCase();

  const reasons: string[] = [];
  const matchedSkills: string[] = [];
  const uncertainties: string[] = [];

  // 1. Hiring / recruitment responsibility (0-30)
  let hiringResponsibility = 0;
  if (!designation && !department) {
    uncertainties.push('Missing designation and department — cannot confirm hiring responsibility.');
  } else if (HIRING_STRONG_RE.test(designation) || /\b(talent|recruit|hr|human resources)\b/i.test(department)) {
    hiringResponsibility = 30;
    reasons.push(`Role indicates recruitment or HR responsibility (${designation || department}).`);
  } else if (HIRING_MODERATE_RE.test(designation)) {
    hiringResponsibility = 20;
    reasons.push(`Role suggests potential hiring influence (${designation}).`);
  } else if (NON_HIRING_RE.test(designation)) {
    hiringResponsibility = 2;
    uncertainties.push(`Designation (${designation}) does not indicate hiring responsibility.`);
  } else {
    hiringResponsibility = 8;
    uncertainties.push(`Unclear whether "${designation}" handles recruiting or referrals.`);
  }

  // 2. Role relevance (0-25)
  let roleRelevance = 0;
  const targetRoleLower = (profile.targetRole ?? '').toLowerCase();
  if (targetRoleLower) {
    const targetTokens = targetRoleLower.split(/\s+/).filter((t) => t.length >= 3);
    const hitTokens = targetTokens.filter((t) => contactText.includes(t));
    if (hitTokens.length > 0) {
      roleRelevance = Math.min(25, 12 + hitTokens.length * 6);
      reasons.push(`Matches target role terms: ${hitTokens.join(', ')}.`);
    }
  }
  if (roleRelevance === 0 && TECH_ROLE_RE.test(`${designation} ${department}`)) {
    roleRelevance = 18;
    reasons.push(`Technical/engineering focus aligns with software candidate profile.`);
  } else if (roleRelevance === 0 && HIRING_STRONG_RE.test(designation)) {
    roleRelevance = 12;
  }

  // 3. Skill & keyword alignment (0-20)
  const candidateSkills = Array.from(
    new Set([
      ...profile.technicalSkills,
      ...profile.programmingLanguages,
      ...profile.frameworksTools,
      ...profile.keywords,
    ])
  );
  for (const skill of candidateSkills) {
    if (skill.length >= 2 && contactText.includes(skill.toLowerCase())) {
      matchedSkills.push(skill);
    }
  }
  let skillAlignment = 0;
  if (matchedSkills.length > 0) {
    skillAlignment = Math.min(20, matchedSkills.length * 5);
    reasons.push(`Direct keyword alignment with resume skills: ${matchedSkills.slice(0, 5).join(', ')}.`);
  } else if (candidateSkills.length === 0) {
    uncertainties.push('No technical skills extracted from resume yet.');
  } else {
    uncertainties.push('No explicit skill keywords listed on contact record.');
  }

  // 4. Experience alignment (0-15)
  let experienceAlignment = 0;
  const isEarlyCareer =
    profile.experience.length === 0 ||
    profile.internships.length > 0 ||
    /\bintern\b|\bfresher\b|\bgraduate\b/i.test(profile.targetRole ?? '');
  if (isEarlyCareer && JUNIOR_RECRUITER_RE.test(designation)) {
    experienceAlignment = 15;
    reasons.push('Campus/early-career recruiter matches your experience stage.');
  } else if (profile.experience.length > 0 && HIRING_STRONG_RE.test(designation)) {
    experienceAlignment = 11;
    reasons.push('Recruiter role aligns with your listed work experience.');
  } else if (profile.projects.length > 0 || profile.experience.length > 0) {
    experienceAlignment = 6;
  } else {
    uncertainties.push('Resume lacks structured experience or projects to calibrate seniority.');
  }

  // 5. Industry / company relevance (0-10)
  let industryRelevance = 0;
  if (!companyName) {
    uncertainties.push('No company associated with this contact.');
  } else if (!industry) {
    industryRelevance = 3;
    uncertainties.push(`Industry not specified for ${companyName}.`);
  } else if (
    /\b(software|tech|saas|ai|data|fintech|cloud|it|internet|product|engineering|startup)\b/i.test(
      industry
    )
  ) {
    industryRelevance = 10;
    reasons.push(`Industry (${industry}) aligns with technical software roles.`);
  } else {
    industryRelevance = 5;
  }

  const score = Math.max(
    0,
    Math.min(
      100,
      hiringResponsibility + roleRelevance + skillAlignment + experienceAlignment + industryRelevance
    )
  );

  return {
    contactId: contact.id,
    score,
    category: categorize(score),
    reasons,
    matchedSkills: matchedSkills.slice(0, 8),
    uncertainties,
    breakdown: {
      hiringResponsibility,
      roleRelevance,
      skillAlignment,
      experienceAlignment,
      industryRelevance,
    },
  };
}
