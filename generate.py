import os
import sys
import json
import asyncio
import edge_tts
from openai import OpenAI

os.makedirs("build/audio", exist_ok=True)

def write_script(topic: str) -> list:
    client = OpenAI(
        api_key=os.environ["GROQ_API_KEY"],
        base_url="https://api.groq.com/openai/v1",
    )
    prompt = f"""
    Write a high-retention educational script about: "{topic}".
    Style: Direct, punchy, tactical business/life breakdown with strong hooks and zero fluff.
    Break it into 12 spoken beats (roughly 12-15 seconds per beat, 30-40 words each).
    Return ONLY a valid JSON array of 12 objects, each with:
    - "id": integer (1 to 12)
    - "caption": short 6-to-10 word punchy on-screen takeaway line
    - "motion": choose one of "TapBody" or "Idle"
    - "narration": exact spoken paragraph (30-40 words)
    """
    res = client.chat.completions.create(
        model="openai/gpt-oss-120b",
        messages=[
            {"role": "system", "content": "Output ONLY a raw JSON array. No markdown fences or extra text."},
            {"role": "user", "content": prompt},
        ],
        temperature=0.7,
    )
    raw = res.choices[0].message.content.strip()
    raw = raw.removeprefix("```json").removeprefix("```").removesuffix("```").strip()
    return json.loads(raw)

async def make_audio(scenes: list, voice: str = "en-US-AndrewNeural"):
    manifest = []
    for s in scenes:
        idx = f"{s['id']:03d}"
        wav_mp3 = f"build/audio/line_{idx}.mp3"
        comm = edge_tts.Communicate(s["narration"], voice)
        await comm.save(wav_mp3)
        manifest.append({
            "id": s["id"],
            "audio": f"/build/audio/line_{idx}.mp3",
            "caption": s["caption"],
            "motion": s.get("motion", "TapBody"),
        })
    with open("build/manifest.json", "w") as f:
        json.dump(manifest, f, indent=2)
    print(f"Generated {len(manifest)} voiceover clips.")

if __name__ == "__main__":
    topic = sys.argv[1] if len(sys.argv) > 1 else "Why Most People Stay Broke Trying To Look Rich"
    scenes = write_script(topic)
    asyncio.run(make_audio(scenes))
    
