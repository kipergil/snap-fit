import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";
import { HttpError } from "./http.js";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  const key = config().ANTHROPIC_API_KEY;
  if (!key) throw new HttpError(503, "Photo analysis isn't configured: set ANTHROPIC_API_KEY.");
  if (!client) client = new Anthropic({ apiKey: key });
  return client;
}

export interface VisionResult {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Sends one JPEG plus a prompt and returns the reply text. Effort defaults to
 * "low": tagging clothes doesn't need long reasoning, and adaptive thinking
 * counts toward max_tokens, so a high effort could cut the JSON off.
 */
export async function analyseImage(prompt: string, imageBase64: string, opts: { deep?: boolean } = {}): Promise<VisionResult> {
  const c = config();
  // Deep scan (paid plans): more effort, a bigger budget for it, and optionally a different model.
  const model = opts.deep ? (c.SNAPFIT_DEEP_MODEL ?? c.SNAPFIT_MODEL) : c.SNAPFIT_MODEL;
  const message = await getClient().messages.create({
    model,
    max_tokens: opts.deep ? c.SNAPFIT_MAX_TOKENS_PAID : c.SNAPFIT_MAX_TOKENS,
    output_config: { effort: opts.deep ? c.SNAPFIT_EFFORT_PAID : c.SNAPFIT_EFFORT },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: imageBase64 } },
          { type: "text", text: prompt },
        ],
      },
    ],
  });

  if (message.stop_reason === "refusal") throw new HttpError(422, "That photo couldn't be analysed. Try another one.");
  if (message.stop_reason === "max_tokens") throw new HttpError(502, "The scan ran out of room. Try again.");

  const text = message.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
  return {
    text,
    model: message.model,
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
  };
}
