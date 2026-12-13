// GET /api/subphoto?id=<12桁> … 情報提供の写真（掲載の前に一郎が取り込むため。idは推測できない長さ。60日で消える）
// GET /api/subphoto?id=<12桁>-<番号> … Instagram 紹介用の追加の写真・動画（2026-12-13 Taku。60日で消える）
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get("id") || "";
  const H = (t) => ({ "content-type": t, "cache-control": "private, no-store", "x-robots-tag": "noindex" });
  if (!env.SUBS) return new Response("not found", { status: 404 });
  if (/^[0-9a-f]{12}-[0-9]{1,2}$/.test(id)) {
    const r = await env.SUBS.getWithMetadata("ex:" + id, { type: "arrayBuffer" });
    if (!r || !r.value) return new Response("not found", { status: 404 });
    return new Response(r.value, { headers: H((r.metadata && r.metadata.type) || "application/octet-stream") });
  }
  if (!/^[0-9a-f]{12}$/.test(id)) return new Response("not found", { status: 404 });
  const b = await env.SUBS.get("ph:" + id);
  if (!b) return new Response("not found", { status: 404 });
  const bin = Uint8Array.from(atob(b), c => c.charCodeAt(0));
  return new Response(bin, { headers: H("image/jpeg") });
}
