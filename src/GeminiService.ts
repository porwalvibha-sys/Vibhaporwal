import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export interface Story {
  title: string;
  content: string;
  imagePrompt: string;
}

export async function generateStory(character: string, value: string, setting: string, theme: string): Promise<Story> {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Write a fun children's story for a 6-year-old (150-200 words). Use very simple English, short sentences, and easy words.
    Character: ${character}
    Value: ${value}
    Theme: ${theme}
    Setting: ${setting}
    Format: JSON.`,
    config: {
      systemInstruction: "You are a professional children's book author for young kids (age 5-7). You write magical, very simple stories that teach important values using easy vocabulary and short sentences.",
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          content: { type: Type.STRING, description: "The full story in markdown format." },
          imagePrompt: { type: Type.STRING, description: "A detailed prompt for generating an illustrative image of the climax of the story." }
        },
        required: ["title", "content", "imagePrompt"]
      }
    }
  });

  const text = response.text;
  if (!text) throw new Error("No magic found in the response!");
  return JSON.parse(text);
}

export async function generateStoryImage(prompt: string): Promise<string | null> {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: {
        parts: [
          { text: `A vibrant, whimsical, high-quality 3D animation (Pixar-style) illustration for a children's story: ${prompt}. Magical lighting, soft colors, friendly atmosphere.` }
        ]
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9"
        }
      }
    });

    const candidate = response.candidates?.[0];
    if (candidate?.content?.parts) {
      for (const part of candidate.content.parts) {
        if (part.inlineData) {
          return `data:image/png;base64,${part.inlineData.data}`;
        }
      }
    }
  } catch (error) {
    console.error("Image generation failed:", error);
  }
  return null;
}
