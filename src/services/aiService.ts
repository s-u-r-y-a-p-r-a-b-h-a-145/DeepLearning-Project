import { GoogleGenAI } from "@google/genai";
import { AttentionState, MoodState } from "../types";

export async function analyzeAttention(base64Image: string): Promise<{
  state: AttentionState;
  mood: MoodState;
  score: number;
  reason: string;
}> {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    console.error("GEMINI_API_KEY is missing from environment variables.");
    return {
      state: "Focused",
      mood: "Neutral",
      score: 0,
      reason: "Configuration Error: API Key missing"
    };
  }

  const ai = new GoogleGenAI({ apiKey });

  try {
    console.log("Calling Gemini API with model: gemini-3-flash-preview");
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            { text: "Act as a highly precise classroom attention analyst. Analyze this classroom frame with maximum detail. Detect the primary student's focus state: Focused (actively engaged), Distracted (looking at something else), Sleepy (eyes closed or nodding), Using Phone (phone visible or hidden in hands), or Looking Away (gazing out window/door). Also detect their emotional mood: Happy, Neutral, Stressed, Bored, or Curious. Return a JSON object with: 'state' (one of the exact strings), 'mood' (one of the exact strings), 'score' (focus score 0-100 based on body language and eye contact), and 'reason' (a detailed 1-sentence explanation of the visual cues observed)." },
            {
              inlineData: {
                mimeType: "image/jpeg",
                data: base64Image.split(',')[1] || base64Image
              }
            }
          ]
        }
      ],
      config: {
        responseMimeType: "application/json"
      }
    });

    if (!response.text) {
      throw new Error("Empty response from Gemini AI");
    }

    const result = JSON.parse(response.text);
    return {
      state: result.state || "Focused",
      mood: result.mood || "Neutral",
      score: result.score || 80,
      reason: result.reason || "Normal behavior"
    };
  } catch (error: any) {
    // Check for quota exceeded error first to avoid noisy logging
    let isQuotaError = false;
    const errorString = String(error);
    
    if (
      error?.message?.includes("RESOURCE_EXHAUSTED") || 
      error?.status === "RESOURCE_EXHAUSTED" ||
      errorString.includes("RESOURCE_EXHAUSTED") ||
      errorString.includes("429") ||
      (error?.error?.code === 429) ||
      (error?.error?.status === "RESOURCE_EXHAUSTED")
    ) {
      isQuotaError = true;
    }

    if (isQuotaError) {
      // Throw a specific error that the UI can catch, without logging to console
      throw new Error("QUOTA_EXCEEDED");
    }

    // Check for transient RPC/XHR errors
    if (errorString.includes("Rpc failed due to xhr error") || errorString.includes("xhr error")) {
      throw new Error("TRANSIENT_RPC_ERROR");
    }

    console.error("AI Analysis failed:", error);
    const errorMsg = error instanceof Error ? error.message : String(error);
    return {
      state: "Focused",
      mood: "Neutral",
      score: 0,
      reason: `AI Error: ${errorMsg}`
    };
  }
}

export async function generateSessionSummary(records: any[]): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || records.length === 0) return "No data available for AI summary.";

  const ai = new GoogleGenAI({ apiKey });
  
  const recordSummary = records.map(r => 
    `Time: ${new Date(r.timestamp).toLocaleTimeString()}, Focus: ${r.focusScore}%, State: ${r.state}, Mood: ${r.mood}, Reason: ${r.metadata?.reason || 'N/A'}`
  ).join('\n');

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: [
        {
          parts: [
            { text: "Analyze the following classroom attention session data and provide a concise, professional summary (3-4 sentences). Highlight key trends in student engagement, emotional shifts, and any notable patterns of distraction. Be specific but brief." },
            { text: recordSummary }
          ]
        }
      ]
    });

    return response.text || "AI was unable to generate a summary for this session.";
  } catch (error) {
    console.error("Failed to generate AI summary:", error);
    return "AI summary generation failed due to a technical error.";
  }
}
