import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  buildMentorPrompts,
  MENTOR_MODEL_NAME,
  type LabMentorRequest,
  type LabMentorResponse,
  type MentorHintLevel,
  type MentorHistoryTurn,
} from './labMentorShared.ts';

export type { LabMentorRequest, LabMentorResponse, MentorHintLevel, MentorHistoryTurn };

const MODEL_NAME = MENTOR_MODEL_NAME;

function getFriendlyGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown AI service error');
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('401')
  ) {
    return {
      status: 403,
      message: 'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Gemini API rate limit reached. Please wait a moment before requesting another hint.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      message: `Configured Gemini model (${MODEL_NAME}) is unavailable. Check API configuration.`,
    };
  }
  if (lower.includes('invalid_argument') || lower.includes('400')) {
    return {
      status: 400,
      message: `Gemini API rejected request parameters: ${raw.slice(0, 180)}`,
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      message: 'Gemini API service is temporarily unavailable. Please retry in a few seconds.',
    };
  }
  return {
    status: 502,
    message: `Unable to reach the AI Lab Mentor right now (${raw.slice(0, 140)}).`,
  };
}

function isTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
}

export async function generateLabMentorHint(
  req: LabMentorRequest,
  apiKeyOverride?: string,
): Promise<LabMentorResponse> {
  const apiKey = (
    apiKeyOverride ??
    (typeof process !== 'undefined' ? process.env?.GEMINI_API_KEY : undefined)
  )?.trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable the AI Lab Mentor.',
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const { systemInstruction, contents } = buildMentorPrompts(req);

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const text = (response.text || '').trim();
      if (!text) {
        throw new Error('Empty response received from Gemini Lab Mentor.');
      }
      return {
        reply: text,
        hintLevel: req.hintLevel,
        templateKey: req.template.key,
        model: MODEL_NAME,
      };
    } catch (err) {
      lastErr = err;
      if (attempt === 0 && isTransientError(err)) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        continue;
      }
      break;
    }
  }

  const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr || 'unknown');
  console.error('[LabMentor] Gemini API error:', rawMsg);
  const mapped = getFriendlyGeminiError(lastErr);
  const finalErr = new Error(mapped.message) as Error & { statusCode?: number };
  finalErr.statusCode = mapped.status;
  throw finalErr;
}
