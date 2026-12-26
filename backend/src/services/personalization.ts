/**
 * Modular personalization service interface prepared for future AI integration.
 * Strictly local and disabled until explicitly configured by the user.
 * No external API calls are made and no user data leaves the device.
 */

export interface PersonalizationRequest {
  subject: string;
  body: string;
  context: {
    hrName?: string | null;
    companyName?: string | null;
    jobPosition?: string | null;
    hrDesignation?: string | null;
    notes?: string | null;
  };
  tone?: 'professional' | 'concise' | 'warm';
}

export interface PersonalizationResponse {
  enabled: boolean;
  provider: string;
  subject: string;
  body: string;
  message: string;
}

export interface PersonalizationProvider {
  readonly id: string;
  isEnabled(): boolean;
  personalize(request: PersonalizationRequest): Promise<PersonalizationResponse>;
}

class DisabledPersonalizationService implements PersonalizationProvider {
  readonly id = 'disabled';

  isEnabled(): boolean {
    return false;
  }

  async personalize(request: PersonalizationRequest): Promise<PersonalizationResponse> {
    return {
      enabled: false,
      provider: this.id,
      subject: request.subject,
      body: request.body,
      message: 'AI personalization is disabled until explicitly configured.',
    };
  }
}

export const personalizationService: PersonalizationProvider =
  new DisabledPersonalizationService();
