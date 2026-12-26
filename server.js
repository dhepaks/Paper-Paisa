import "dotenv/config";
import express from "express";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const API_KEY = process.env.SARVAM_API_KEY;

if (!API_KEY) {
  console.warn("Warning: SARVAM_API_KEY is not set in .env or environment.");
}

app.use(cors());
app.use(express.json({ limit: "12mb" }));
app.use(express.static(path.join(__dirname, "public")));

const LANG_CODE_MAP = {
  English: "en-IN",
  Hindi: "hi-IN",
  Telugu: "te-IN",
  Tamil: "ta-IN",
  Kannada: "kn-IN",
};

// Valid bulbul:v4-flash speakers mapped by language_code and persona
const PRESET_SPEAKER_MAP = {
  "en-IN": {
    Mom: "simran_en_conversation",
    Dad: "dev_en_conversational",
    Grandma: "roopa_en_conversational",
    Grandpa: "shubh_en_narration_gentle",
  },
  "hi-IN": {
    Mom: "simran_hi_conversation",
    Dad: "aditya_hi_conversational",
    Grandma: "roopa_hi_conversational",
    Grandpa: "ashok_hi_character",
  },
  "te-IN": {
    Mom: "kavitha_te_conversation",
    Dad: "tarun_te_narration",
    Grandma: "pooja_te_conversation",
    Grandpa: "venkat_te_narration",
  },
  "ta-IN": {
    Mom: "thenmozhi_ta_customer",
    Dad: "arun_ta_customer",
    Grandma: "meenakshi_ta_narration",
    Grandpa: "vijay_ta_narration",
  },
  "kn-IN": {
    Mom: "chaitra_kn_conversation",
    Dad: "chetan_kn_conversation",
    Grandma: "suchitra_kn_narration",
    Grandpa: "prajwal_kn_narration",
  },
};

function resolveLangCode(lang) {
  if (!lang) return "en-IN";
  if (LANG_CODE_MAP[lang]) return LANG_CODE_MAP[lang];
  if (/^[a-z]{2}-IN$/i.test(lang)) return lang;
  return "en-IN";
}

function resolveSpeaker(persona, speaker, langCode = "en-IN") {
  // Accept explicit speaker only if it follows the bulbul:v4-flash naming format (e.g. simran_en_conversation)
  if (speaker && speaker.includes("_")) return speaker;
  const langMap = PRESET_SPEAKER_MAP[langCode] || PRESET_SPEAKER_MAP["en-IN"];
  return langMap[persona] || langMap.Mom;
}

function formatINR(num) {
  const n = Number(num) || 0;
  return "₹" + n.toLocaleString("en-IN");
}

function fallbackNudge({ merchant, amount, persona, language }) {
  const numericAmount = Number(amount) || 500;
  const amt = formatINR(numericAmount);
  const place = merchant || "that";
  if (numericAmount <= 200) {
    const praiseByLang = {
      English: `Only ${amt} on ${place}? Proud of how carefully you're spending today!`,
      Hindi: `${place} पर सिर्फ़ ${amt}? शाबाश, बहुत समझदारी से खर्च किया!`,
      Telugu: `${place} మీద కేవలం ${amt}? చాలా జాగ్రత్తగా ఖర్చు చేసావ్, శభాష్!`,
      Tamil: `${place}-க்கு வெறும் ${amt} தானா? செம சிக்கனமா செலவு பண்ணியிருக்க!`,
      Kannada: `${place} ಮೇಲೆ ಬರೀ ${amt}? ತುಂಬಾ ಚೆನ್ನಾಗಿ ಉಳಿತಾಯ ಮಾಡುತ್ತಿದ್ದೀಯ!`,
    };
    return praiseByLang[language] || praiseByLang.English;
  }
  const byLang = {
    English: `${amt} on ${place}? That's real cash—sure it's worth it?`,
    Hindi: `${place} पर ${amt}? हाथ से नोट गिनो, फिर तय करो!`,
    Telugu: `${place} మీద ${amt}? నిజమైన నోట్లతో లెక్కించి ఆలోచించు!`,
    Tamil: `${place}-க்கு ${amt}? கையில எண்ணிப் பார்த்து செலவு பண்ணு!`,
    Kannada: `${place} ಮೇಲೆ ${amt}? ಕೈಯಲ್ಲಿ ನೋಟು ಎಣಿಸಿ ಯೋಚಿಸಿ!`,
  };
  return byLang[language] || byLang.English;
}

// a. Health check
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", app: "Paper Paisa" });
});

// Decide whether visible text describes an active payment or checkout screen.
// The Sarvam key stays on the server; Android sends only a bounded text sample.
app.post("/api/payment-screen", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const screenText = typeof req.body?.screenText === "string" ? req.body.screenText.trim() : "";
  const packageName = typeof req.body?.packageName === "string" ? req.body.packageName.slice(0, 160) : "";

  if (!screenText) {
    return res.status(400).json({ error: "screenText is required" });
  }
  if (screenText.length > 2000) {
    return res.status(400).json({ error: "screenText must be 2000 characters or fewer" });
  }
  if (!API_KEY) {
    return res.status(503).json({ error: "SARVAM_API_KEY is missing on the server." });
  }

  try {
    const upstream = await fetch("https://api.sarvam.ai/v2/systemone", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": API_KEY,
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        model: "sarvam-prism",
        state: { package_name: packageName, visible_screen_text: screenText },
        questions: {
          payment_screen: {
            type: "noul",
            instructions: "Is the visible screen an active purchase checkout, payment selection, or payment confirmation screen where the user is about to pay for goods or services? Answer yes only for an active payment flow. Do not classify order history, receipts, wallet home screens, or general mentions of payment as active payment screens.",
          },
        },
      }),
    });

    if (!upstream.ok) {
      const details = await upstream.text();
      console.error("Sarvam /payment-screen error:", upstream.status, details);
      return res.status(502).json({ error: "Payment screen classification failed" });
    }

    const data = await upstream.json();
    const probability = Number(data?.answers?.payment_screen?.noul);
    if (!Number.isFinite(probability)) {
      console.error("Sarvam /payment-screen returned no probability");
      return res.status(502).json({ error: "Payment screen classification returned an invalid response" });
    }

    return res.json({ isPaymentPage: probability >= 0.9, probability });
  } catch (err) {
    console.error("Sarvam /payment-screen exception:", err.message);
    return res.status(502).json({ error: "Payment screen classification failed" });
  }
});

// b. Real-time contextual family feedback line
app.post("/api/nudge", async (req, res) => {
  const {
    merchant = "Swiggy",
    category = "Food",
    amount = 500,
    persona = "Mom",
    language = "English",
    todayTotal = amount,
    stage = "start",
  } = req.body || {};

  const numericAmount = Number(amount) || 0;
  const numericToday = Number(todayTotal) || numericAmount;

  if (!API_KEY) {
    return res.status(200).json({
      text: fallbackNudge({ merchant, amount: numericAmount, persona, language }),
      fallback: true,
    });
  }

  // Amount-aware tone: genuinely appreciate small/frugal spends!
  let toneInstruction = "";
  if (numericAmount <= 200 || numericToday <= 500) {
    toneInstruction =
      "Tone: WARM APPRECIATION & PROUD PRAISE. This is a small, disciplined spend—genuinely compliment the user for keeping expenses low and being mindful.";
  } else if (numericAmount <= 999) {
    toneInstruction =
      "Tone: GENTLE & PLAYFUL. A modest everyday spend—light teasing with warmth, encouraging them to stay mindful.";
  } else {
    toneInstruction =
      "Tone: WITTY REALITY CHECK. A big spend—react with relatable, affectionate Indian family humor about how much cash that really is.";
  }

  let stageHint = "";
  if (stage === "halfway") {
    stageHint = "Context: They are halfway through counting the physical rupee notes.";
  } else if (stage === "done") {
    stageHint = "Context: They just finished counting every single physical rupee note—give a crisp wrap-up thought.";
  }

  try {
    const systemPrompt = [
      `You are the user's ${persona} reacting to a real UPI expense in a natural, grounded Indian family tone.`,
      toneInstruction,
      stageHint,
      `Respond strictly in ${language} script/language.`,
      `Rules: ONE crisp sentence only. Maximum 15 words. Never preachy, never robotic, no quotes, no hashtags, no emojis.`,
      `Mention the exact amount or merchant naturally so it feels personal and immediate.`,
    ]
      .filter(Boolean)
      .join(" ");

    const userPrompt = `Expense: ${formatINR(numericAmount)} on ${merchant} (${category}). Total spent today: ${formatINR(numericToday)}. Give your instant reaction.`;

    const upstream = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": API_KEY,
      },
      body: JSON.stringify({
        model: "sarvam-105b-conversations",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.8,
        max_tokens: 80,
      }),
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      console.error("Sarvam /nudge error:", upstream.status, errText);
      return res.json({
        text: fallbackNudge({ merchant, amount, persona, language }),
        fallback: true,
      });
    }

    const data = await upstream.json();
    let text = data?.choices?.[0]?.message?.content?.trim() || "";
    text = text.replace(/^["'“”]+|["'“”]+$/g, "").trim();

    if (!text) {
      text = fallbackNudge({ merchant, amount, persona, language });
    }

    return res.json({ text });
  } catch (err) {
    console.error("Sarvam /nudge exception:", err.message);
    return res.json({
      text: fallbackNudge({ merchant, amount, persona, language }),
      fallback: true,
    });
  }
});

// c. Expressive voice playback via Sarvam Bulbul TTS (or cloned voice_id)
app.post("/api/tts", async (req, res) => {
  const {
    text,
    language_code,
    language,
    speaker,
    persona,
    voice_id,
  } = req.body || {};

  if (!text || !text.trim()) {
    return res.status(400).json({ error: "text is required" });
  }
  if (!API_KEY) {
    return res.status(500).json({ error: "SARVAM_API_KEY is missing on the server." });
  }

  const resolvedLang = resolveLangCode(language_code || language);
  const resolvedSpeaker = resolveSpeaker(persona, speaker, resolvedLang);

  // If a cloned voice_id is passed, try Sarvam Instant Voice Cloning TTS first
  if (voice_id) {
    try {
      const cloneResp = await fetch("https://api.sarvam.ai/voices/clone", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": API_KEY,
        },
        body: JSON.stringify({
          voice_id,
          text: text.trim(),
          language_code: resolvedLang,
        }),
      });
      if (cloneResp.ok) {
        const cloneData = await cloneResp.json();
        const audio = cloneData?.audios?.[0] || cloneData?.audio;
        if (audio) {
          return res.json({ audio, format: "wav", source: "clone" });
        }
      } else {
        console.warn("Cloned voice TTS failed, falling back to Bulbul:", cloneResp.status);
      }
    } catch (err) {
      console.warn("Cloned voice TTS exception, falling back to Bulbul:", err.message);
    }
  }

  // Standard Bulbul TTS (bulbul:v4-flash)
  try {
    const ttsResp = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": API_KEY,
      },
      body: JSON.stringify({
        model: "bulbul:v4-flash",
        text: text.trim(),
        target_language_code: resolvedLang,
        language_code: resolvedLang,
        speaker: resolvedSpeaker,
      }),
    });

    if (!ttsResp.ok) {
      const errText = await ttsResp.text();
      console.error("Sarvam /tts error:", ttsResp.status, errText);
      // Graceful fallback to bulbul:v3 if v4-flash rejects speaker name
      const fallbackResp = await fetch("https://api.sarvam.ai/text-to-speech", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": API_KEY,
        },
        body: JSON.stringify({
          model: "bulbul:v3",
          text: text.trim(),
          target_language_code: resolvedLang,
          speaker: "priya",
        }),
      });
      if (!fallbackResp.ok) {
        const fbErr = await fallbackResp.text();
        console.error("Sarvam /tts fallback error:", fallbackResp.status, fbErr);
        return res.status(fallbackResp.status).json({ error: "TTS synthesis failed", details: fbErr });
      }
      const fbData = await fallbackResp.json();
      return res.json({
        audio: fbData?.audios?.[0] || "",
        format: "wav",
        source: "bulbul:v3-fallback",
      });
    }

    const data = await ttsResp.json();
    return res.json({
      audio: data?.audios?.[0] || "",
      format: "wav",
      source: "bulbul:v4-flash",
    });
  } catch (err) {
    console.error("Sarvam /tts exception:", err.message);
    return res.status(500).json({ error: "TTS request failed" });
  }
});

// d. Custom voice cloning (10s sample blob forwarded to Sarvam Voices API)
app.post("/api/voice-clone", async (req, res) => {
  const {
    audioBase64,
    mimeType = "audio/webm",
    persona = "Mom",
    language = "English",
  } = req.body || {};

  const fallbackSpeaker = resolveSpeaker(persona, null, resolveLangCode(language));

  if (!audioBase64) {
    return res.status(400).json({ error: "audioBase64 is required" });
  }

  if (!API_KEY) {
    return res.json({
      voice_id: null,
      fallback_speaker: fallbackSpeaker,
      persona,
      mode: "preset_fallback",
      message: "SARVAM_API_KEY missing; mapped to matched Bulbul preset speaker.",
    });
  }

  try {
    const buffer = Buffer.from(audioBase64, "base64");
    const ext = mimeType.includes("wav") ? "wav" : mimeType.includes("mp4") ? "mp4" : "webm";
    const blob = new Blob([buffer], { type: mimeType });

    const form = new FormData();
    form.append("file", blob, `${persona.toLowerCase().replace(/\s+/g, "-")}.${ext}`);
    form.append("name", `PaperPaisa-${persona}`);
    form.append("language", resolveLangCode(language));

    const upstream = await fetch("https://api.sarvam.ai/voices/create", {
      method: "POST",
      headers: {
        "api-subscription-key": API_KEY,
      },
      body: form,
    });

    if (!upstream.ok) {
      const errText = await upstream.text();
      console.warn("Sarvam /voices/create failed, using preset fallback:", upstream.status, errText);
      return res.json({
        voice_id: null,
        fallback_speaker: fallbackSpeaker,
        persona,
        mode: "preset_fallback",
        message: "Voice sample captured locally; using matched Bulbul preset voice.",
      });
    }

    const data = await upstream.json();
    const voiceId = data?.voice_id || data?.id || null;
    return res.json({
      voice_id: voiceId,
      fallback_speaker: fallbackSpeaker,
      persona,
      mode: voiceId ? "cloned" : "preset_fallback",
      message: voiceId
        ? `Custom voice cloned for ${persona}!`
        : "Using matched Bulbul preset voice.",
    });
  } catch (err) {
    console.warn("Sarvam /voice-clone exception, using preset fallback:", err.message);
    return res.json({
      voice_id: null,
      fallback_speaker: fallbackSpeaker,
      persona,
      mode: "preset_fallback",
      message: "Voice sample saved; using matched Bulbul preset voice.",
    });
  }
});

app.listen(PORT, () => {
  console.log(`Paper Paisa MVP running at http://localhost:${PORT}`);
});
