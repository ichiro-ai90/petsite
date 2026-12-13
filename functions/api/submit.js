// POST /api/submit … 「ペットOKのお店・スポットを教えて」フォームの受け口（11/24 Taku「サイト内に自作。登録をトリガーに一郎が作る」）
// - 受け取った内容を GitHub の issue（ラベル shop-submit）にする。写真は KV に60日だけ置き、/api/subphoto?id= で取り出す
// - それを合図に .github/workflows/submit-intake.yml が公式サイトを確かめて、掲載のPRを作る
// - 個人情報（メール・氏名・電話）は受け取らない。IPは保存せず、連投よけのハッシュだけ1日で消える形でKVに置く
// - 必要な Secret：SUBMIT_GH_TOKEN（petsite の Issues だけ書ける細かいトークン）。任意：TURNSTILE_SECRET
const REPO = "ichiro-ai90/petsite";
function J(o, s = 200) { return new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json; charset=utf-8" } }); }
const T = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, n);
async function sha(s) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 24); }
async function gh(env, path, method, body) {
  const r = await fetch("https://api.github.com/repos/" + REPO + path, { method, headers: { authorization: "Bearer " + env.SUBMIT_GH_TOKEN, accept: "application/vnd.github+json", "user-agent": "petnavi-submit", "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error("github " + r.status);
  return r.json();
}
const PICK = (v, ok) => (Array.isArray(v) ? v : [v]).filter(x => ok.includes(x)).filter((x, i, a) => a.indexOf(x) === i);
const SEATS = ["店内OK", "テラス席OK", "屋外の席OK"], SIZES = ["小型犬OK", "中型犬OK", "大型犬OK"];
const IGC = (d) => ({ ig_ok: !!d.ig_ok, credit: T(d.credit, 40).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/[/?].*$/, "").replace(/[^A-Za-z0-9._]/g, "").slice(0, 30) });  // 埼玉県の投稿：Instagram @nico.1sh1kawa での紹介の許可（2026-12-13 Taku）
async function saveExtras(env, id, d) {  // Instagram 紹介用の追加の写真（8枚まで）と動画（1本・20MBまで）。KVに60日だけ置き、/api/subphoto?id=<id>-<番号> で取り出す
  const out = [];
  if (!env.SUBS || !d.ig_ok) return out;
  const KINDS = ["料理", "外観", "店内", "ペットと"];
  const ex = Array.isArray(d.extra) ? d.extra.slice(0, 8) : [];
  for (const x of ex) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(x && x.d || ""));
    if (!m || m[1].length > 2000000 || !KINDS.includes(x.k)) continue;
    const n = out.length + 1;
    await env.SUBS.put("ex:" + id + "-" + n, Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)), { expirationTtl: 60 * 86400, metadata: { type: "image/jpeg" } });
    out.push({ n, k: x.k, t: "image" });
  }
  const v = /^data:(video\/(?:mp4|quicktime|webm));base64,([A-Za-z0-9+/=]+)$/.exec(String(d.video || ""));
  if (v && v[2].length <= 28000000) {
    const n = out.length + 1;
    await env.SUBS.put("ex:" + id + "-" + n, Uint8Array.from(atob(v[2]), c => c.charCodeAt(0)), { expirationTtl: 60 * 86400, metadata: { type: v[1] } });
    out.push({ n, k: "動画", t: "video" });
  }
  return out;
}
const PREFS = "北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県".split(" ");
export async function onRequestPost({ request, env }) {
  if (!env.SUBMIT_GH_TOKEN) return J({ ok: false, error: "disabled" }, 503);
  let d; try { d = await request.json(); } catch { return J({ ok: false, error: "bad" }, 400); }
  if (d.hp) return J({ ok: true });  // 迷惑投稿よけの見えない欄に入力があれば、受け付けたふりをして捨てる
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (env.TURNSTILE_SECRET) {
    const f = new FormData(); f.append("secret", env.TURNSTILE_SECRET); f.append("response", T(d.ts, 2048)); f.append("remoteip", ip);
    const v = await (await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: f })).json();
    if (!v.success) return J({ ok: false, error: "robot" }, 400);
  }
  if (env.SUBS) {  // 1日あたり同じ回線から5件まで
    const k = "rl:" + (await sha(ip + new Date().toISOString().slice(0, 10)));
    const n = +(await env.SUBS.get(k) || 0);
    if (n >= 5) return J({ ok: false, error: "limit" }, 429);
    await env.SUBS.put(k, String(n + 1), { expirationTtl: 86400 });
  }
  if (d.kind === "report") {  // おでかけ一覧のお店ごとの報告（誤り・閉店・新しい情報）。.github/workflows/odekake-ai.yml が確かめて直す
    const WHAT = ["お店で過ごした様子を投稿する（写真）", "Instagram・公式サイトなどを知っている", "ペットと入れる条件が違う", "閉店・移転している", "ペット同伴ができなくなった", "そのほかの誤り"];
    const r = { kind: "report", sid: T(d.sid, 12).replace(/[^0-9u]/g, ""), name: T(d.name, 80), pref: PREFS.includes(d.pref) ? d.pref : "",
      what: WHAT.includes(d.what) ? d.what : "そのほかの誤り", url: T(d.url, 300), tabelog: T(d.tabelog, 300),
      ig: T(d.ig, 80).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/[/?].*$/, ""),
      dog: PICK(d.dog, SEATS.concat(["ペットは入れない"])), size: PICK(d.size, SIZES), note: T(d.note, 400),
      rel: ["お店の人", "利用した人"].includes(d.rel) ? d.rel : "利用した人", at: new Date().toISOString() };
    if (!r.sid || !r.name) return J({ ok: false, error: "required" }, 400);
    if (r.url && !/^https?:\/\/[^\s]{4,}$/.test(r.url)) r.url = "";
    if (r.tabelog && !/^https:\/\/tabelog\.com\/[a-z]+\/A\d{4}\/A\d{6}\/\d+\/?/.test(r.tabelog)) r.tabelog = "";
    if (r.ig && !/^[A-Za-z0-9._]{1,30}$/.test(r.ig)) r.ig = "";
    r.id = (await sha(r.sid + r.what + r.at)).slice(0, 12);
    if (r.pref === "埼玉県") Object.assign(r, IGC(d));
    r.photo_ok = !!d.photo_ok; r.photo = "";
    if (d.photo && r.photo_ok) {  // 写真はKVに60日だけ置く（odekake-ai.yml が確かめて取り込む）
      const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(d.photo));
      if (!m || m[1].length > 1400000) return J({ ok: false, error: "photo" }, 400);
      if (env.SUBS) { await env.SUBS.put("ph:" + r.id, m[1], { expirationTtl: 60 * 86400 }); r.photo = r.id; }
    }
    if (r.ig_ok) r.extras = await saveExtras(env, r.id, d);
    if (r.what === "お店で過ごした様子を投稿する（写真）" && !r.photo) return J({ ok: false, error: "photo" }, 400);
    const body = "おでかけ一覧への報告です（自動登録）。一郎が確かめて、確かめられたら自動で直します。\n\n```json\n" + JSON.stringify(r, null, 1) + "\n```";
    try { await gh(env, "/issues", "POST", { title: "報告：" + r.name + "（" + r.what + "）", body, labels: r.ig_ok && (r.photo || (r.extras || []).length) ? ["shop-report", "insta-ok"] : ["shop-report"] }); }
    catch (e) { return J({ ok: false, error: "save" }, 502); }
    return J({ ok: true, id: r.id });
  }
  const o = { kind: d.kind === "spot" ? "spot" : "shop", name: T(d.name, 80), pref: PREFS.includes(d.pref) ? d.pref : "", where: T(d.where, 60),
    url: T(d.url, 300), ig: T(d.ig, 80).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/[/?].*$/, ""),
    dog: PICK(d.dog, SEATS), size: PICK(d.size, SIZES),
    note: T(d.note, 400), rel: ["お店・施設の人", "利用した人"].includes(d.rel) ? d.rel : "利用した人", photo_ok: !!d.photo_ok, at: new Date().toISOString() };
  if (!o.name || !o.pref || (!/^https?:\/\/[^\s]{4,}$/.test(o.url) && !/^[A-Za-z0-9._]{1,30}$/.test(o.ig))) return J({ ok: false, error: "required" }, 400);
  const id = (await sha(o.name + o.pref + o.at)).slice(0, 12);
  let photo = "";
  if (d.photo && o.photo_ok) {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(d.photo));
    if (!m || m[1].length > 1400000) return J({ ok: false, error: "photo" }, 400);
    if (env.SUBS) { await env.SUBS.put("ph:" + id, m[1], { expirationTtl: 60 * 86400 }); photo = id; }  // 写真はKVに60日だけ置く（掲載時に一郎がサイトへ取り込む）
  }
  o.photo = photo; o.id = id;
  if (o.pref === "埼玉県") Object.assign(o, IGC(d));
  if (o.ig_ok) o.extras = await saveExtras(env, id, d);
  const body = "フォームからの情報提供です（自動登録）。一郎が公式サイトを確認して、掲載のPRを作ります。\n\n```json\n" + JSON.stringify(o, null, 1) + "\n```";
  try { await gh(env, "/issues", "POST", { title: "情報提供：" + o.name + "（" + o.pref + "）", body, labels: (o.kind === "shop" ? ["shop-submit", "odekake"] : ["shop-submit"]).concat(o.ig_ok && (o.photo || (o.extras || []).length) ? ["insta-ok"] : []) }); }
  catch (e) { return J({ ok: false, error: "save" }, 502); }
  return J({ ok: true, id });
}
