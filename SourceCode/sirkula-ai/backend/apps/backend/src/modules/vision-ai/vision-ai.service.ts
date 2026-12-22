import fs from 'fs';
import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenAI, Type } from '@google/genai';
import {
  FoodRiskCategory,
  VisionAnalysisResponse,
  VisionAnalysisResponseSchema,
} from '@sirkula/shared-types';
import { getEnv } from '../../config/env.js';

export const DETERMINISTIC_FALLBACK_VISION: VisionAnalysisResponse = {
  items: [
    {
      menu_name: 'Gulai Cincang Daging Sapi & Nasi Putih',
      category: FoodRiskCategory.WET_COCONUT_MILK,
      estimated_portions: 35,
      estimated_weight_kg: 8.5,
      contains_coconut_milk: true,
      animal_feed_suitable: true,
      ai_confidence_score: 0.94,
    },
    {
      menu_name: 'Ayam Goreng Lengkuas & Sambal',
      category: FoodRiskCategory.DRY_FRIED,
      estimated_portions: 25,
      estimated_weight_kg: 4.5,
      contains_coconut_milk: false,
      animal_feed_suitable: true,
      ai_confidence_score: 0.91,
    },
  ],
  batch_summary: 'Prasmanan Gulai Cincang Sapi, Nasi Putih & Ayam Goreng',
  recommended_container: '2 Box Kontainer Makanan Standar (40L)',
  highest_risk_category: FoodRiskCategory.WET_COCONUT_MILK,
  total_portions: 60,
  total_weight_kg: 13.0,
};

const VALID_RISK_CATEGORIES = new Set<string>(Object.values(FoodRiskCategory));
const GEMINI_FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
];

function isPlaceholderKey(key?: string): boolean {
  const trimmed = key?.trim();
  if (!trimmed) return true;
  return (
    trimmed === 'mock-gemini-key' ||
    trimmed.startsWith('YOUR_') ||
    trimmed.startsWith('your-')
  );
}

function isGoogleApiKey(key?: string): boolean {
  const trimmed = key?.trim() || '';
  return trimmed.startsWith('AQ.') || trimmed.startsWith('AIza');
}

function normalizeRiskCategory(value: unknown, fallback: FoodRiskCategory = FoodRiskCategory.DRY_FRIED): FoodRiskCategory {
  if (typeof value === 'string' && VALID_RISK_CATEGORIES.has(value)) {
    return value as FoodRiskCategory;
  }
  return fallback;
}

function extractImagePayload(imageBase64: string, fallbackMimeType?: string): { mimeType: string; data: string } {
  const match = imageBase64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/i);
  const mimeType = match?.[1] || fallbackMimeType || 'image/jpeg';
  const data = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/i, '').trim();
  return { mimeType, data };
}

@Injectable()
export class VisionAiService {
  private readonly logger = new Logger(VisionAiService.name);

  async analyzeFoodImage(imageBase64?: string, mimeType?: string): Promise<VisionAnalysisResponse> {
    const env = getEnv();
    const rawGeminiKey = !isPlaceholderKey(env.GEMINI_API_KEY) ? env.GEMINI_API_KEY.trim() : '';
    const rawAiKey = !isPlaceholderKey(env.AI_API_KEY) ? env.AI_API_KEY!.trim() : '';
    const baseUrl = env.AI_BASE_URL?.trim() || '';

    const geminiKey = rawGeminiKey || (isGoogleApiKey(rawAiKey) ? rawAiKey : '');
    const openAiKey = rawAiKey && !isGoogleApiKey(rawAiKey) ? rawAiKey : '';

    this.logger.log(
      `analyzeFoodImage: hasImage=${Boolean(imageBase64)}, len=${imageBase64?.length ?? 0}, geminiKey=${geminiKey ? 'set' : 'none'}, openAiKey=${openAiKey ? 'set' : 'none'}, baseUrl=${baseUrl || 'none'}, geminiModel=${env.GEMINI_MODEL}`
    );

    if (!imageBase64 || (!geminiKey && !openAiKey)) {
      this.logger.warn(
        `Skipping AI Vision: hasImage=${Boolean(imageBase64)}, hasKey=${Boolean(geminiKey || openAiKey)}. Returning fallback.`
      );
      return DETERMINISTIC_FALLBACK_VISION;
    }

    // 1. OpenAI-Compatible Custom Endpoint (only when explicitly configured with non-Google key)
    if (baseUrl && openAiKey) {
      try {
        return await this.callOpenAiCompatibleVision(
          baseUrl,
          openAiKey,
          env.AI_MODEL,
          imageBase64,
          mimeType
        );
      } catch (err: any) {
        this.logger.warn(`OpenAI-compatible Vision failed (${err.message}).`);
        if (!geminiKey) {
          this.logger.warn('No Gemini fallback key configured. Using deterministic fallback.');
          return DETERMINISTIC_FALLBACK_VISION;
        }
        this.logger.log('Falling back to direct Google Gemini SDK...');
      }
    }

    // 2. Direct Google Gemini GenAI SDK Endpoint
    if (geminiKey) {
      try {
        return await this.callGeminiVision(geminiKey, env.GEMINI_MODEL, env.AI_MODEL, imageBase64, mimeType);
      } catch (err: any) {
        this.logger.warn(`Gemini Vision error (${err.message}). Using deterministic fallback.`);
        return DETERMINISTIC_FALLBACK_VISION;
      }
    }

    return DETERMINISTIC_FALLBACK_VISION;
  }

  private async callGeminiVision(
    apiKey: string,
    preferredGeminiModel: string,
    fallbackAiModel: string,
    imageBase64: string,
    fallbackMimeType?: string
  ): Promise<VisionAnalysisResponse> {
    const ai = new GoogleGenAI({ apiKey });
    const { mimeType, data } = extractImagePayload(imageBase64, fallbackMimeType);

    const prompt = `
Analisis gambar makanan atau camilan/hidangan dari Indonesia ini untuk triase keamanan pangan mikrobiologis SIRKULA-AI.
Identifikasi makanan yang terlihat secara akurat dalam Bahasa Indonesia (contoh: "Tempe Goreng", "Nasi Kotak Ayam Bakar", "Gulai Cincang Sapi", "Roti Manis", "Gorengan Bakwan & Tahu").
Jangan mengarang makanan yang tidak terlihat di gambar.
Klasifikasikan setiap item ke salah satu kategori risiko mikrobiologis:
- WET_COCONUT_MILK (makanan bersantan/berkuah santan seperti gulai, opor, rendang basah, lodeh)
- WET_NON_COCONUT (sop, soto bening, capcay, tumisan berkuah tanpa santan)
- MOIST_PROTEIN_CARB (nasi, mie, ayam bumbu, lauk basah/lembab tanpa kuah santan)
- DRY_FRIED (gorengan, tempe goreng, tahu goreng, ayam goreng kering, kerupuk/keripik, rendang kering)
- BAKERY_PASTRY (roti, kue kering/basah, pastry, buah potong)
Berikan estimasi porsi yang realistis, berat dalam kg, rekomendasi wadah logistik (dalam Bahasa Indonesia), serta ringkasan 1 kalimat dalam Bahasa Indonesia untuk batch_summary.
Tentukan juga apakah makanan cocok untuk pakan ternak (maggot BSF / ikan / unggas).
    `.trim();

    const candidateSet = new Set<string>();
    const addCandidate = (model?: string) => {
      const m = model?.trim();
      if (!m || m.startsWith('ag/') || m === 'gemini-2.5-flash') return;
      candidateSet.add(m);
    };
    addCandidate(preferredGeminiModel);
    addCandidate(fallbackAiModel);
    for (const model of GEMINI_FALLBACK_MODELS) {
      addCandidate(model);
    }

    let lastError: Error | null = null;
    for (const model of candidateSet) {
      try {
        this.logger.log(`Calling Google Gemini Vision SDK (model: ${model}, mimeType: ${mimeType})`);
        const response = await ai.models.generateContent({
          model,
          contents: [
            prompt,
            {
              inlineData: {
                mimeType,
                data,
              },
            },
          ],
          config: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      menu_name: { type: Type.STRING },
                      category: {
                        type: Type.STRING,
                        enum: [
                          'WET_COCONUT_MILK',
                          'WET_NON_COCONUT',
                          'MOIST_PROTEIN_CARB',
                          'DRY_FRIED',
                          'BAKERY_PASTRY',
                        ],
                      },
                      estimated_portions: { type: Type.INTEGER },
                      estimated_weight_kg: { type: Type.NUMBER },
                      contains_coconut_milk: { type: Type.BOOLEAN },
                      animal_feed_suitable: { type: Type.BOOLEAN },
                      ai_confidence_score: { type: Type.NUMBER },
                    },
                    required: [
                      'menu_name',
                      'category',
                      'estimated_portions',
                      'estimated_weight_kg',
                      'contains_coconut_milk',
                      'animal_feed_suitable',
                      'ai_confidence_score',
                    ],
                  },
                },
                batch_summary: { type: Type.STRING },
                recommended_container: { type: Type.STRING },
                highest_risk_category: {
                  type: Type.STRING,
                  enum: [
                    'WET_COCONUT_MILK',
                    'WET_NON_COCONUT',
                    'MOIST_PROTEIN_CARB',
                    'DRY_FRIED',
                    'BAKERY_PASTRY',
                  ],
                },
                total_portions: { type: Type.INTEGER },
                total_weight_kg: { type: Type.NUMBER },
              },
              required: [
                'items',
                'batch_summary',
                'recommended_container',
                'highest_risk_category',
                'total_portions',
                'total_weight_kg',
              ],
            },
          },
        });

        const responseText = response.text?.trim();
        if (!responseText) {
          throw new Error('Empty response from Gemini Vision API');
        }

        const cleanJson = responseText
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/```\s*$/i, '')
          .trim();

        const parsed = JSON.parse(cleanJson);
        const validated = VisionAnalysisResponseSchema.safeParse(parsed);

        if (validated.success) {
          return validated.data;
        }

        return this.adaptPartialVisionData(parsed);
      } catch (err: any) {
        lastError = err instanceof Error ? err : new Error(String(err));
        this.logger.warn(`Gemini model ${model} failed: ${lastError.message.slice(0, 200)}`);
      }
    }

    throw lastError || new Error('All Gemini Vision candidate models failed');
  }

  private async callOpenAiCompatibleVision(
    baseUrl: string,
    apiKey: string,
    model: string,
    imageBase64: string,
    fallbackMimeType?: string
  ): Promise<VisionAnalysisResponse> {
    const { mimeType, data } = extractImagePayload(imageBase64, fallbackMimeType);
    const imageUrl = `data:${mimeType};base64,${data}`;

    const prompt = `
Analyze this food or packaged snack/dish image from Indonesia for microbiology food safety triage. Identify the exact food, dish, or snack visible (e.g. Kripik / Bisreng / Keripik Pedas / Nasi / Gulai / etc.).
Return a single JSON object adhering strictly to this schema:
{
  "items": [
    {
      "menu_name": "Accurate name of dish or snack (e.g. Kripik Bujangan Bisreng)",
      "category": "WET_COCONUT_MILK" | "WET_NON_COCONUT" | "MOIST_PROTEIN_CARB" | "DRY_FRIED" | "BAKERY_PASTRY",
      "estimated_portions": number,
      "estimated_weight_kg": number,
      "contains_coconut_milk": boolean,
      "animal_feed_suitable": boolean,
      "ai_confidence_score": number (0.0 to 1.0)
    }
  ],
  "batch_summary": "Brief 1-sentence summary of all foods",
  "recommended_container": "Packaging recommendation",
  "highest_risk_category": "WET_COCONUT_MILK" | "WET_NON_COCONUT" | "MOIST_PROTEIN_CARB" | "DRY_FRIED" | "BAKERY_PASTRY",
  "total_portions": number,
  "total_weight_kg": number
}
`;

    let resolvedBaseUrl = baseUrl;
    const inDocker = fs.existsSync('/.dockerenv') || Boolean(process.env.DOCKER_CONTAINER);
    if (
      inDocker &&
      (resolvedBaseUrl.includes('localhost') || resolvedBaseUrl.includes('127.0.0.1'))
    ) {
      resolvedBaseUrl = resolvedBaseUrl
        .replace('localhost', 'host.docker.internal')
        .replace('127.0.0.1', 'host.docker.internal');
    }

    const endpoint = `${resolvedBaseUrl.replace(/\/+$/, '')}/chat/completions`;
    this.logger.log(`Calling OpenAI-compatible Vision Endpoint: ${endpoint} (model: ${model})`);

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content: 'You are an AI Food Safety & Bio-Thermal Triage Engine. Return ONLY valid JSON, with no markdown code fences or extra text.',
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: imageUrl } },
            ],
          },
        ],
        temperature: 0.1,
        stream: false,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`OpenAI-compatible endpoint failed: ${res.status} ${res.statusText} - ${errBody}`);
    }

    const rawText = await res.text();
    this.logger.log(`Raw AI response: ${rawText.slice(0, 300)}`);
    let contentString = rawText.trim();

    // Handle SSE stream fallback if proxy returns stream chunks
    if (contentString.startsWith('data:')) {
      const lines = contentString.split('\n');
      let combined = '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('data:') && !trimmed.includes('[DONE]')) {
          try {
            const chunk = JSON.parse(trimmed.slice(5).trim());
            const delta = chunk.choices?.[0]?.delta?.content || chunk.choices?.[0]?.message?.content || '';
            combined += delta;
          } catch {
            // ignore non-json SSE lines
          }
        }
      }
      contentString = combined.trim();
    } else {
      const data: any = JSON.parse(contentString);
      contentString = (data.choices?.[0]?.message?.content || '').trim();
    }

    if (!contentString) {
      throw new Error('Empty response content from AI vision model');
    }

    const cleanJson = contentString
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();

    const parsed = JSON.parse(cleanJson);
    const validated = VisionAnalysisResponseSchema.safeParse(parsed);
    if (validated.success) {
      return validated.data;
    }

    return this.adaptPartialVisionData(parsed);
  }

  private adaptPartialVisionData(parsed: any): VisionAnalysisResponse {
    const rawItems =
      Array.isArray(parsed.items) && parsed.items.length > 0
        ? parsed.items
        : [
            {
              menu_name:
                typeof parsed.batch_summary === 'string' &&
                parsed.batch_summary.trim() &&
                !parsed.batch_summary.toLowerCase().includes('no food')
                  ? parsed.batch_summary.slice(0, 50)
                  : 'Camilan / Makanan Kemasan',
              category: parsed.highest_risk_category || FoodRiskCategory.DRY_FRIED,
              estimated_portions: Number(parsed.total_portions) || 1,
              estimated_weight_kg: Number(parsed.total_weight_kg) || 0.25,
              contains_coconut_milk: false,
              animal_feed_suitable: true,
              ai_confidence_score: 0.88,
            },
          ];

    const totalWeight = rawItems.reduce(
      (sum: number, it: any) => sum + (Number(it.estimated_weight_kg) || 0.5),
      0
    );
    const totalPortions = rawItems.reduce(
      (sum: number, it: any) => sum + (Number(it.estimated_portions) || 1),
      0
    );

    const normalizedItems = rawItems.map((it: any) => ({
      menu_name: String(it.menu_name || 'Lauk / Camilan Makanan').slice(0, 120),
      category: normalizeRiskCategory(it.category, FoodRiskCategory.DRY_FRIED),
      estimated_portions: Math.max(1, Math.round(Number(it.estimated_portions) || 1)),
      estimated_weight_kg: Number(Math.max(0.1, Number(it.estimated_weight_kg) || 0.5).toFixed(2)),
      contains_coconut_milk: Boolean(it.contains_coconut_milk),
      animal_feed_suitable: it.animal_feed_suitable ?? true,
      ai_confidence_score: Math.min(1, Math.max(0, Number(it.ai_confidence_score) || 0.88)),
    }));

    return {
      items: normalizedItems,
      batch_summary: String(parsed.batch_summary || 'Makanan Terdeteksi AI').slice(0, 255),
      recommended_container: String(parsed.recommended_container || 'Kantong / Box Makanan Standar').slice(0, 150),
      highest_risk_category: normalizeRiskCategory(
        parsed.highest_risk_category,
        normalizedItems[0]?.category || FoodRiskCategory.DRY_FRIED
      ),
      total_portions: Math.max(1, Math.round(totalPortions)),
      total_weight_kg: Number(Math.max(0.1, totalWeight).toFixed(1)),
    };
  }
}
