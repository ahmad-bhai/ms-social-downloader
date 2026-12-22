const UPSTREAM_API_BASE = (
  process.env.MS_SOCIAL_API_BASE || "https://ms-social-download.vercel.app/api"
).trim();

const UPSTREAM_API_KEY = (
  process.env.MS_SOCIAL_API_KEY || "ms_67be815b5432658dfb11a431d866b830e322e5dd"
).trim();

function extractUrl(raw) {
  const match = String(raw || "").trim().match(/https?:\/\/\S+/i);
  return match ? match[0] : "";
}

function safeFilename(name, fallback) {
  const cleaned = String(name || fallback)
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return cleaned || fallback;
}

function buildUpstreamUrl(videoUrl, type) {
  const sep = UPSTREAM_API_BASE.includes("?") ? "&" : "?";
  return (
    `${UPSTREAM_API_BASE}${sep}` +
    `v=${encodeURIComponent(UPSTREAM_API_KEY)}` +
    `&url=${encodeURIComponent(videoUrl)}` +
    `&type=${encodeURIComponent(type)}`
  );
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  if (req.method === "OPTIONS") return res.status(200).end();

  const videoUrl = extractUrl(req.query.url || req.query.vl || "");
  const type = String(req.query.type || "json").toLowerCase();

  if (!videoUrl) {
    return res.status(400).json({ ok: false, error: "Valid media URL is required" });
  }

  if (!["json", "video", "audio"].includes(type)) {
    return res.status(400).json({ ok: false, error: "Invalid type parameter" });
  }

  try {
    if (type === "json") {
      const upstreamRes = await fetch(buildUpstreamUrl(videoUrl, "json"), {
        cache: "no-store"
      });
      const text = await upstreamRes.text();
      let payload = null;
      try {
        payload = JSON.parse(text);
      } catch (_) {
        return res.status(502).json({ ok: false, error: "Upstream returned non-JSON response" });
      }

      if (!upstreamRes.ok || payload?.ok === false) {
        return res.status(upstreamRes.status || 502).json({
          ok: false,
          error: payload?.error || payload?.message || "Failed to fetch media info"
        });
      }

      const data = payload.data || payload;
      return res.status(200).json({
        ok: true,
        title: data.title || "Media Ready",
        description: data.description || data.desc || data.caption || data.title || "",
        author: data.author || data.creator || data.nickname || "",
        duration: data.duration || "",
        cover: data.cover || data.thumbnail || "",
        videoUrl: data.video || data.play || "",
        audioUrl: data.audio || data.music || ""
      });
    }

    const mediaRes = await fetch(buildUpstreamUrl(videoUrl, type), {
      cache: "no-store"
    });
    if (!mediaRes.ok) {
      return res.status(mediaRes.status || 502).json({
        ok: false,
        error: `Failed to download ${type}`
      });
    }

    const ext = type === "audio" ? "mp3" : "mp4";
    const contentType =
      mediaRes.headers.get("content-type") ||
      (type === "audio" ? "audio/mpeg" : "video/mp4");
    const disposition =
      mediaRes.headers.get("content-disposition") ||
      `attachment; filename="${safeFilename("MagicScripts_Media", "media")}.${ext}"`;

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", disposition);

    const buffer = Buffer.from(await mediaRes.arrayBuffer());
    return res.status(200).send(buffer);
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Server error"
    });
  }
}
