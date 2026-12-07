import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import type {
  CameraSearchResponse,
  CameraSightingRecord,
  ClaimAntiScamAudit,
  LocalityCameraNode,
  PublicFoundItem,
  SemanticMatchResponse,
} from '../src/types/campus.ts';

const MatchItemSchema = z.object({
  itemId: z.string().min(1),
  matchScore: z.number().min(0).max(100),
  confidence: z.enum(['high', 'medium', 'low']),
  matchingClues: z.array(z.string()),
  differences: z.array(z.string()),
  explanation: z.string(),
});

const GeminiMatchResponseSchema = z.object({
  matches: z.array(MatchItemSchema).max(5),
  summary: z.string(),
  warning: z.string(),
});

const ClaimAuditSchema = z.object({
  verificationScore: z.number().min(0).max(100),
  riskLevel: z.enum(['low_risk', 'needs_review', 'high_risk']),
  verifiedFacts: z.array(z.string()),
  suspiciousSignals: z.array(z.string()),
  recommendedAction: z.enum(['approve_candidate', 'request_in_person_id', 'reject_likely_false']),
  summary: z.string(),
});

const ReverseWatchlistSchema = z.object({
  matches: z
    .array(
      z.object({
        lostReportId: z.string().min(1),
        matchScore: z.number().min(0).max(100),
        explanation: z.string(),
      })
    )
    .max(5),
});

const CameraSearchGeminiSchema = z.object({
  verdict: z.enum(['spotted_on_camera', 'turned_in_nearby', 'not_spotted']),
  summary: z.string(),
  notice: z.string(),
  cameraChecks: z.array(
    z.object({
      cameraId: z.string().min(1),
      sighted: z.boolean(),
      sightingId: z.string().nullable().optional(),
      matchScore: z.number().min(0).max(100),
      observation: z.string(),
      differences: z.array(z.string()),
    })
  ),
});

export interface SemanticMatchInput {
  queryText: string;
  itemName?: string;
  category?: string;
  location?: string;
  lostDate?: string;
  color?: string;
  approxSize?: string;
  brand?: string;
  model?: string;
  uniqueMarks?: string;
  imageDataUrl?: string | null;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  return { mimeType, data: match[2] };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function findSemanticMatches(
  input: SemanticMatchInput,
  candidates: PublicFoundItem[]
): Promise<SemanticMatchResponse> {
  if (candidates.length === 0) {
    return {
      matches: [],
      summary: 'No unclaimed found items are currently in the campus catalog.',
      warning: 'AI suggestions are estimated relevance scores and are not proof of ownership.',
    };
  }

  const ai = getGeminiClient();

  const candidateCatalog = candidates.map((item) => ({
    itemId: item.id,
    name: item.name,
    description: item.description,
    category: item.category,
    location: item.location,
    foundDate: item.foundDate,
    foundTime: item.foundTime ?? undefined,
    color: item.color,
    approxSize: item.approxSize ?? undefined,
    brandOrModel: item.brandOrModel ?? undefined,
    itemCondition: item.itemCondition ?? undefined,
  }));

  const lostDetails = [
    input.itemName ? `Item Name: ${input.itemName}` : null,
    `Description: ${input.queryText}`,
    input.category && input.category !== 'All' ? `Category: ${input.category}` : null,
    input.color ? `Color: ${input.color}` : null,
    input.approxSize ? `Approximate Size: ${input.approxSize}` : null,
    input.brand ? `Brand: ${input.brand}` : null,
    input.model ? `Model: ${input.model}` : null,
    input.uniqueMarks ? `Unique Identifying Marks: ${input.uniqueMarks}` : null,
    input.location && input.location !== 'All' ? `Last Seen Location: ${input.location}` : null,
    input.lostDate ? `Approximate Lost Date: ${input.lostDate}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const promptText = `You are FindIt AI, a semantic lost-and-found matching engine for a university campus.
Compare the student's lost-item report (and optional photo if provided) against the available found-item catalog below.

Rules:
1. Use semantic understanding, not exact keyword matching (e.g., "dark laptop bag" matches "Black commuter backpack with padded laptop sleeve"; "earphones in green sleeve" matches "Wireless earbuds in olive silicone case").
2. Evaluate item type, color, brand/material, distinctive features (keychains, stickers, cases, carabiners), campus location proximity, and date plausibility (a found item date should generally be on or after the approximate lost date, though slight date memory errors are possible).
3. Return at most the top 5 plausible matches sorted by descending matchScore (0-100). Omit completely unrelated items (e.g., matchScore < 15) unless nothing else is remotely plausible.
4. matchScore is an estimated semantic relevance score (0-100), NOT a calibrated probability of ownership.
5. For each match, list concrete matchingClues, honest differences or missing/uncertain details, and a clear 1-2 sentence explanation.
6. Never claim a match proves ownership. Always set the warning field to clearly note that AI suggestions are not proof of ownership.
7. Only use itemId values that appear verbatim in the candidate catalog.

LOST ITEM REPORT:
${lostDetails}

AVAILABLE FOUND ITEMS CATALOG (JSON):
${JSON.stringify(candidateCatalog, null, 2)}`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

  if (input.imageDataUrl) {
    const parsedImage = parseDataUrl(input.imageDataUrl);
    if (parsedImage) {
      parts.push({
        inlineData: {
          mimeType: parsedImage.mimeType,
          data: parsedImage.data,
        },
      });
    }
  }
  parts.push({ text: promptText });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction:
        'You are an accurate, cautious campus lost-and-found semantic matcher. Always output valid JSON adhering strictly to the schema. Never fabricate item IDs or claim proof of ownership.',
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          matches: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                itemId: { type: Type.STRING, description: 'Exact ID of the found item from the catalog.' },
                matchScore: { type: Type.INTEGER, description: 'Estimated relevance score from 0 to 100.' },
                confidence: {
                  type: Type.STRING,
                  enum: ['high', 'medium', 'low'],
                  description: 'Qualitative confidence level reflecting uncertainty.',
                },
                matchingClues: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Specific shared attributes or semantic clues.',
                },
                differences: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: 'Differences, discrepancies, or unverified details.',
                },
                explanation: {
                  type: Type.STRING,
                  description: 'Concise explanation of why the item may match and any uncertainty.',
                },
              },
              required: ['itemId', 'matchScore', 'confidence', 'matchingClues', 'differences', 'explanation'],
            },
          },
          summary: { type: Type.STRING, description: 'Brief overall summary of match quality.' },
          warning: {
            type: Type.STRING,
            description: 'Explicit reminder that AI suggestions are not proof of ownership.',
          },
        },
        required: ['matches', 'summary', 'warning'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty matching response.');
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned malformed JSON during matching.');
  }

  const validated = GeminiMatchResponseSchema.parse(parsedJson);
  const candidateMap = new Map(candidates.map((c) => [c.id, c]));

  const enrichedMatches = validated.matches
    .filter((m) => candidateMap.has(m.itemId))
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 5)
    .map((m) => ({
      ...m,
      matchScore: Math.max(0, Math.min(100, Math.round(m.matchScore))),
      item: candidateMap.get(m.itemId),
    }));

  return {
    matches: enrichedMatches,
    summary: validated.summary,
    warning: validated.warning || 'AI suggestions are estimated relevance scores and are not proof of ownership.',
  };
}

export async function auditClaimAgainstItem(input: {
  item: {
    id: string;
    name: string;
    description: string;
    category: string;
    location: string;
    foundDate: string;
    color: string;
    hiddenVerification: string | null;
  };
  claimantOwnershipProof: string;
}): Promise<ClaimAntiScamAudit> {
  const ai = getGeminiClient();

  const hiddenDetailSection = input.item.hiddenVerification?.trim()
    ? input.item.hiddenVerification.trim()
    : 'No hidden verification secret was recorded by the finder; evaluate whether the claimant supplies specific, plausible non-public ownership knowledge beyond merely repeating the public listing.';

  const promptText = `You are FindIt AI Anti-Scam Claim Auditor for a university Lost & Found office.
Your job is to protect rightful owners from fraudulent or fishing claims.

Analyze the claimant's private ownership proof against:
1. The PUBLIC found-item listing (which anyone online can read!).
2. The HIDDEN verification secret recorded privately at intake (which only the true owner or campus staff know).

Anti-Scam Evaluation Criteria:
- HIGH RISK (reject_likely_false, score 0-39): Claimant merely repeats or paraphrases words already in the public listing without adding any non-public verifiable facts, gives overly vague generic statements ("it is my black bag from library"), OR directly contradicts the hidden verification secret.
- NEEDS REVIEW (request_in_person_id, score 40-74): Claimant provides plausible details not in the public listing, or partially aligns with the hidden secret, or no hidden secret was recorded so an in-person ID & physical inspection is required.
- LOW RISK (approve_candidate, score 75-100): Claimant accurately identifies specific non-public details that clearly align with the hidden verification secret without contradicting facts. Still advise standard student ID verification at pickup.

FOUND ITEM (PUBLIC LISTING):
ID: ${input.item.id}
Name: ${input.item.name}
Category: ${input.item.category}
Color: ${input.item.color}
Location: ${input.item.location}
Found Date: ${input.item.foundDate}
Public Description: ${input.item.description}

PRIVATE HIDDEN VERIFICATION SECRET (NEVER PUBLIC):
${hiddenDetailSection}

CLAIMANT'S SUBMITTED OWNERSHIP PROOF:
${input.claimantOwnershipProof}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: promptText,
    config: {
      systemInstruction:
        'You are a strict anti-fraud verification analyst for a campus lost and found desk. Flag fishing attempts where claimants copy public text or contradict hidden facts. Output valid JSON only.',
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          verificationScore: {
            type: Type.INTEGER,
            description: 'Anti-scam verification confidence score from 0 to 100.',
          },
          riskLevel: {
            type: Type.STRING,
            enum: ['low_risk', 'needs_review', 'high_risk'],
            description: 'Fraud/scam risk classification for administrator triage.',
          },
          verifiedFacts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Specific non-public facts or hidden clues accurately provided by the claimant.',
          },
          suspiciousSignals: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Red flags such as parroting public description, contradictions, or generic vagueness.',
          },
          recommendedAction: {
            type: Type.STRING,
            enum: ['approve_candidate', 'request_in_person_id', 'reject_likely_false'],
            description: 'Recommended administrator action.',
          },
          summary: {
            type: Type.STRING,
            description: 'Concise 1-2 sentence assessment for the human administrator.',
          },
        },
        required: [
          'verificationScore',
          'riskLevel',
          'verifiedFacts',
          'suspiciousSignals',
          'recommendedAction',
          'summary',
        ],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty claim audit response.');
  }

  const validated = ClaimAuditSchema.parse(JSON.parse(rawText));
  return {
    ...validated,
    verificationScore: Math.max(0, Math.min(100, Math.round(validated.verificationScore))),
  };
}

export async function matchFoundItemAgainstLostReports(
  foundItem: PublicFoundItem,
  activeLostReports: Array<{
    id: string;
    name: string;
    description: string;
    category: string;
    location: string;
    lostDate: string;
    color: string;
    approxSize?: string | null;
    brand?: string | null;
    model?: string | null;
    uniqueMarks?: string | null;
  }>
): Promise<Array<{ lostReportId: string; matchScore: number; explanation: string }>> {
  if (activeLostReports.length === 0) return [];

  const ai = getGeminiClient();

  const promptText = `You are FindIt AI Proactive Watchlist Engine.
A newly approved found item is now available on campus. Compare it against all currently active lost-item reports to alert students whose missing items may have just been found.

Return up to 5 lostReportId matches with matchScore >= 55 (0-100 estimated relevance). Omit unrelated reports.

NEWLY APPROVED FOUND ITEM:
${JSON.stringify(
  {
    id: foundItem.id,
    name: foundItem.name,
    description: foundItem.description,
    category: foundItem.category,
    location: foundItem.location,
    foundDate: foundItem.foundDate,
    foundTime: foundItem.foundTime ?? undefined,
    color: foundItem.color,
    approxSize: foundItem.approxSize ?? undefined,
    brandOrModel: foundItem.brandOrModel ?? undefined,
    itemCondition: foundItem.itemCondition ?? undefined,
  },
  null,
  2
)}

ACTIVE LOST REPORTS:
${JSON.stringify(activeLostReports, null, 2)}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: promptText,
    config: {
      systemInstruction:
        'Match newly found campus items against active student lost reports using semantic reasoning. Only return IDs present in ACTIVE LOST REPORTS.',
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          matches: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                lostReportId: { type: Type.STRING },
                matchScore: { type: Type.INTEGER },
                explanation: { type: Type.STRING },
              },
              required: ['lostReportId', 'matchScore', 'explanation'],
            },
          },
        },
        required: ['matches'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) return [];

  const parsed = ReverseWatchlistSchema.parse(JSON.parse(rawText));
  const validIds = new Set(activeLostReports.map((r) => r.id));

  return parsed.matches
    .filter((m) => validIds.has(m.lostReportId) && m.matchScore >= 55)
    .map((m) => ({
      lostReportId: m.lostReportId,
      matchScore: Math.max(0, Math.min(100, Math.round(m.matchScore))),
      explanation: m.explanation,
    }));
}

export async function analyzeLocalityCameras(input: {
  locality: string;
  lostDate: string;
  areaDetail?: string;
  itemDescription: string;
  imageDataUrl?: string | null;
  cameras: LocalityCameraNode[];
  sightings: CameraSightingRecord[];
  nearbyFoundItems: PublicFoundItem[];
}): Promise<CameraSearchResponse> {
  if (input.cameras.length === 0) {
    return {
      locality: input.locality,
      searchedDate: input.lostDate,
      totalCamerasChecked: 0,
      verdict: 'not_spotted',
      summary: `No monitored security cameras are registered for ${input.locality}.`,
      notice:
        'Locality camera checks search recorded Campus Safety camera logs and turned-in desk inventory for the chosen area and date.',
      cameraResults: [],
      nearbyFoundItems: input.nearbyFoundItems,
    };
  }

  const ai = getGeminiClient();

  const promptText = `You are FindIt AI Campus Locality Camera Investigator.
A student or visitor lost their project or item on a specific date in a specific campus locality and wants to check ALL cameras covering that locality to see whether it was spotted on camera or turned in nearby.

USER SEARCH REQUEST:
- Locality: ${input.locality}
- Specific Area / Room / Landmark (optional): ${input.areaDetail?.trim() || 'Entire locality'}
- Date Lost: ${input.lostDate}
- Lost Project or Item Description: ${input.itemDescription}

ALL CAMERAS IN THIS LOCALITY (you MUST return one entry in cameraChecks for EVERY cameraId below):
${JSON.stringify(
  input.cameras.map((c) => ({
    cameraId: c.id,
    cameraName: c.cameraName,
    zoneDetail: c.zoneDetail,
    coverageNotes: c.coverageNotes,
    status: c.status,
  })),
  null,
  2
)}

RECORDED CAMERA SIGHTING LOGS AROUND ${input.lostDate} IN ${input.locality}:
${JSON.stringify(
  input.sightings.map((s) => ({
    sightingId: s.id,
    cameraId: s.cameraId,
    sightingDate: s.sightingDate,
    sightingTime: s.sightingTime,
    detectedObject: s.detectedObject,
    description: s.description,
    linkedFoundItemId: s.linkedFoundItemId,
  })),
  null,
  2
)}

ITEMS TURNED IN TO ${input.locality} DESK AROUND ${input.lostDate}:
${JSON.stringify(
  input.nearbyFoundItems.map((fi) => ({
    foundItemId: fi.id,
    name: fi.name,
    description: fi.description,
    foundDate: fi.foundDate,
    color: fi.color,
  })),
  null,
  2
)}

Rules:
1. Check EVERY camera in ALL CAMERAS IN THIS LOCALITY and return one object per cameraId in cameraChecks.
2. Use semantic reasoning (e.g., "engineering sensor project" matches "Clear Plastic Robotics & Electronics Project Box"; "capstone poster roll" matches "Black Telescoping Capstone Poster Tube"; "laptop bag" matches "Black Commuter Laptop Backpack").
3. Consider date proximity: exact date sightings score higher; sightings within 1-2 days can still be flagged as near-date matches with a note in differences.
4. If a camera has no sighting matching the user's description (or no sightings logged for that camera), set sighted: false, sightingId: null, matchScore: 0, and write a brief clear observation (e.g., "Checked recorded logs for this zone around ${input.lostDate}; no matching item or project spotted.").
5. Only use cameraId and sightingId values verbatim from the lists above.
6. Set overall verdict:
   - "spotted_on_camera" if at least one camera sighting plausibly matches (matchScore >= 45)
   - "turned_in_nearby" if no camera sighting matched, yet an item turned in to that locality desk plausibly matches
   - "not_spotted" if neither cameras nor nearby desk intake show a plausible match.
7. Never claim absolute certainty; always include a clear Campus Safety verification reminder in notice.`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (input.imageDataUrl) {
    const parsedImage = parseDataUrl(input.imageDataUrl);
    if (parsedImage) {
      parts.push({
        inlineData: {
          mimeType: parsedImage.mimeType,
          data: parsedImage.data,
        },
      });
    }
  }
  parts.push({ text: promptText });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: { parts },
    config: {
      systemInstruction:
        'You are a careful campus safety camera log analyzer. Inspect every camera in the locality honestly, never invent sightings or IDs, and output strictly valid JSON.',
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          verdict: {
            type: Type.STRING,
            enum: ['spotted_on_camera', 'turned_in_nearby', 'not_spotted'],
          },
          summary: { type: Type.STRING },
          notice: { type: Type.STRING },
          cameraChecks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                cameraId: { type: Type.STRING },
                sighted: { type: Type.BOOLEAN },
                sightingId: { type: Type.STRING, nullable: true },
                matchScore: { type: Type.INTEGER },
                observation: { type: Type.STRING },
                differences: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['cameraId', 'sighted', 'matchScore', 'observation', 'differences'],
            },
          },
        },
        required: ['verdict', 'summary', 'notice', 'cameraChecks'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty camera inspection response.');
  }

  const validated = CameraSearchGeminiSchema.parse(JSON.parse(rawText));
  const sightingMap = new Map(input.sightings.map((s) => [s.id, s]));
  const foundItemMap = new Map(input.nearbyFoundItems.map((fi) => [fi.id, fi]));
  const aiCheckMap = new Map(validated.cameraChecks.map((c) => [c.cameraId, c]));

  const cameraResults = input.cameras.map((cam) => {
    const check = aiCheckMap.get(cam.id);
    const matchedSighting =
      check?.sightingId && sightingMap.has(check.sightingId)
        ? sightingMap.get(check.sightingId)!
        : null;
    const isSighted = Boolean(check?.sighted && matchedSighting);
    const linkedFoundItem =
      matchedSighting?.linkedFoundItemId && foundItemMap.has(matchedSighting.linkedFoundItemId)
        ? foundItemMap.get(matchedSighting.linkedFoundItemId)!
        : null;

    return {
      cameraId: cam.id,
      cameraName: cam.cameraName,
      zoneDetail: cam.zoneDetail,
      sightingId: matchedSighting ? matchedSighting.id : null,
      sighted: isSighted,
      sightingDate: matchedSighting ? matchedSighting.sightingDate : null,
      sightingTime: matchedSighting ? matchedSighting.sightingTime : null,
      matchScore: isSighted ? Math.max(0, Math.min(100, Math.round(check?.matchScore ?? 0))) : 0,
      observation:
        check?.observation ||
        `Reviewed ${cam.cameraName} (${cam.zoneDetail}) around ${input.lostDate}; no matching sighting detected.`,
      differences: check?.differences || [],
      linkedFoundItem,
    };
  });

  cameraResults.sort((a, b) => Number(b.sighted) - Number(a.sighted) || b.matchScore - a.matchScore);

  return {
    locality: input.locality,
    searchedDate: input.lostDate,
    totalCamerasChecked: input.cameras.length,
    verdict: validated.verdict,
    summary: validated.summary,
    notice:
      validated.notice ||
      'Camera detections come from Campus Safety logged frames for this locality and require staff verification before release.',
    cameraResults,
    nearbyFoundItems: input.nearbyFoundItems,
  };
}

