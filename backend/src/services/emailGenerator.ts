import type { CandidateProfile } from './resumeParser.js';

export interface DraftGenerationInput {
  profile: CandidateProfile;
  contact: {
    firstName: string;
    lastName: string | null;
    title: string | null;
    companyName: string | null;
  };
  matchReasons: string[];
  matchedSkills: string[];
  resumeName: string;
  senderName?: string | null;
  senderEmail?: string | null;
  signature?: string | null;
}

export interface GeneratedDraft {
  subject: string;
  body: string;
  provider: string;
  groundedSkills: string[];
}

/**
 * Generates a concise, natural, strictly grounded outreach email draft using
 * ONLY real resume details and verified contact metadata.
 * Never fabricates company research, job openings, relationships, or skills.
 */
export function generatePersonalizedDraft(input: DraftGenerationInput): GeneratedDraft {
  const hrFirst = input.contact.firstName.trim();
  const company = input.contact.companyName?.trim() || null;
  const targetRole = input.profile.targetRole?.trim() || null;
  const senderName =
    input.senderName?.trim() || input.profile.fullName?.trim() || 'Candidate';

  // Pick up to 3 verified skills (prefer matched skills first, then candidate's real skills)
  const fallbackSkills = [
    ...input.profile.programmingLanguages,
    ...input.profile.frameworksTools,
    ...input.profile.technicalSkills,
  ];
  const groundedSkills = Array.from(
    new Set([...input.matchedSkills, ...fallbackSkills])
  ).slice(0, 3);

  const firstProject = input.profile.projects[0]?.slice(0, 120) || null;
  const firstExp = input.profile.experience[0]?.slice(0, 120) || null;

  const subject = targetRole
    ? company
      ? `${targetRole} inquiry — ${company}`
      : `${targetRole} inquiry — ${senderName}`
    : company
      ? `Reaching out regarding opportunities at ${company}`
      : `Introduction — ${senderName}`;

  const lines: string[] = [`Hi ${hrFirst},`, ''];

  // Honest opening without inventing job postings or fake research
  if (company && targetRole) {
    lines.push(
      `I am reaching out to introduce myself and inquire about potential ${targetRole} opportunities at ${company}.`
    );
  } else if (company) {
    lines.push(
      `I am reaching out to introduce myself and ask if there are any relevant software or technical openings on the team at ${company}.`
    );
  } else if (targetRole) {
    lines.push(
      `I am reaching out to introduce myself regarding potential ${targetRole} opportunities you may be hiring for.`
    );
  } else {
    lines.push(
      'I am reaching out to introduce myself and explore whether my background could be a fit for any upcoming openings on your team.'
    );
  }

  // Grounded qualifications sentence
  if (groundedSkills.length > 0 && firstProject) {
    lines.push(
      '',
      `My background includes working with ${groundedSkills.join(', ')}. Recently, I worked on: ${firstProject}.`
    );
  } else if (groundedSkills.length > 0 && firstExp) {
    lines.push(
      '',
      `My background includes ${groundedSkills.join(', ')}, and experience in: ${firstExp}.`
    );
  } else if (groundedSkills.length > 0) {
    lines.push('', `My technical background includes ${groundedSkills.join(', ')}.`);
  }

  lines.push(
    '',
    'I would be grateful if you could share any suitable openings or point me to the right person on your team. I have noted my resume for reference.',
    ''
  );

  if (input.signature?.trim()) {
    lines.push(input.signature.trim());
  } else {
    lines.push('Best regards,', senderName);
    if (input.senderEmail?.trim()) {
      lines.push(input.senderEmail.trim());
    }
  }

  return {
    subject,
    body: lines.join('\n'),
    provider: 'local-grounded-v1',
    groundedSkills,
  };
}
