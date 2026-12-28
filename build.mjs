// Turns the review pages in this folder into the website in _site/.
//   balatro.html  ->  _site/balatro/index.html, with its clips and pictures as separate files,
//   links to the previous and next review, and a front page that lists every review.
// A page's clips and pictures are in the folder with its name (balatro/), or inside the page itself.
// No packages needed: node build.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const EXT = { "video/mp4": "mp4", "video/webm": "webm", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "font/woff2": "woff2" };
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const unesc = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g, (_, n) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[n]);
const longDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m && MONTHS[+m[2] - 1] ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : ""; };
const find = (html, re) => { const m = re.exec(html); return m ? unesc(m[1].replace(/<[^>]+>/g, "")).trim() : ""; };

/** "Balatro (1).html" is the browser's name for a second download of balatro.html. */
export const slugOf = (file) => file.replace(/\.html?$/i, "").replace(/\s*\(\d+\)$/, "").normalize("NFKD").toLowerCase()
  .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "review";

/** Move the clips, pictures and font out of the page into files of their own. */
export function unpack(html) {
  const files = [], out = [];
  let at = 0;
  for (;;) {
    const i = html.indexOf('"data:', at);
    if (i < 0) break;
    const end = html.indexOf('"', i + 1), comma = html.indexOf(",", i), ext = EXT[html.slice(i + 6, comma).replace(/;base64$/, "")];
    if (end < 0) break;
    if (comma < end && ext && html.slice(comma - 7, comma) === ";base64") {
      const name = `${ext === "woff2" ? "font" : ext === "mp4" || ext === "webm" ? "clip" : "picture"}-${files.length + 1}.${ext}`;
      files.push({ name, data: Buffer.from(html.slice(comma + 1, end), "base64") });
      out.push(html.slice(at, i + 1), name, '"');
    } else out.push(html.slice(at, end + 1));
    at = end + 1;
  }
  return { html: out.join("") + html.slice(at), files };
}

/**
 * Older pages list each moment again below the pictures. Put the quote under the picture or clip
 * with the same caption, and keep the list only for moments that have none.
 */
export function quotesUnderPictures(html) {
  return html.replace(/<section\b[\s\S]*?<\/section>/g, (sec) => sec.replace(/<details><summary>\d+ moments? from the recording<\/summary><ul class="moments">([\s\S]*?)<\/ul><\/details>/, (_, list, at) => {
    let before = sec.slice(0, at);
    const all = [...list.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    // One picture for each moment, in the same order: a quote with no note goes under its bare picture.
    const paired = (before.match(/<figure><img\b/g) ?? []).length === all.length;
    const left = all.filter((li, n) => {
      const m = /^([\s\S]*?)\s*(<q>[\s\S]*)?$/.exec(li), cap = `<figcaption>${m[1]}</figcaption>`, i = m[1] ? before.lastIndexOf(cap) : -1;
      if (!m[1] && m[2] && paired) {
        let k = -1;
        before = before.replace(/(<figure><img\b[^>]*>)<\/figure>|<figure><img\b/g, (f, bare) => (++k === n && bare ? `${bare}<figcaption>${m[2]}</figcaption></figure>` : f));
        return before.indexOf(m[2]) < 0;
      }
      if (i < 0) return true;
      before = `${before.slice(0, i)}<figcaption>${m[1]}${m[2] ?? ""}</figcaption>${before.slice(i + cap.length)}`;
      return false;
    });
    const rest = left.length ? `<details><summary>${left.length} more moment${left.length === 1 ? "" : "s"} from the recording</summary><ul class="moments">${left.map((l) => `<li>${l}</li>`).join("\n")}</ul></details>` : "";
    return `\0${before}${rest}`;
  }).replace(/^[\s\S]*\0/, ""));
}

/** The clips and pictures in the page's own folder. On the site they sit right beside the page. */
export function beside(html, folder, from) {
  const files = new Map(), missing = [];
  const out = html.replace(/"([a-z0-9-]+)\/((?:clip|picture|font)-[0-9a-f]+\.[a-z0-9]+)"/g, (all, dir, name) => {
    if (dir !== folder) return all;
    const path = join(from, dir, name);
    if (!files.has(name)) existsSync(path) ? files.set(name, readFileSync(path)) : missing.push(name);
    return `"${name}"`;
  });
  return { html: out, files: [...files].map(([name, data]) => ({ name, data })), missing: [...new Set(missing)] };
}

export function readPage(file, raw, from = ".") {
  if (!/^\s*<!doctype html/i.test(raw) || !/<\/html>\s*$/i.test(raw)) throw new Error("it isn't a complete web page, so save it from Exegesis again");
  const own = beside(raw, file.replace(/\.html?$/i, ""), from), inside = unpack(own.html), files = [...own.files, ...inside.files], html = quotesUnderPictures(inside.html);
  const meta = (n) => find(html, new RegExp(`<meta name="${n}" content="([^"]*)"`));
  const slug = meta("aggy:slug");
  return {
    file, html, files, missing: own.missing,
    slug: /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug) ? slug : slugOf(file),
    was: meta("aggy:was").split(" ").filter((s) => /^[a-z0-9][a-z0-9-]{0,63}$/.test(s)),
    saved: meta("aggy:saved"),
    date: meta("aggy:date"),
    title: find(html, /<h1[^>]*>([\s\S]*?)<\/h1>/) || find(html, /<title>([\s\S]*?)<\/title>/) || file,
    verdict: find(html, /<p class="lede">([\s\S]*?)<\/p>/),
    score: find(html, /<p class="score[^>]*>([\s\S]*?)<\/p>/) || find(html, /<dt>Score<\/dt><dd>([\s\S]*?)<\/dd>/),
    font: files.find((f) => f.name.startsWith("font"))?.name ?? "",
    heads: /font-family:Archivo;src:url\("(?:[^"]*\/)?([\w.-]+)"/.exec(html)?.[1] ?? "",
    cover: files.find((f) => f.name.startsWith("picture"))?.name ?? "",
  };
}

/** One entry per review: the copy saved last wins. Newest review first. */
export function pickLatest(pages) {
  const by = new Map();
  for (const p of pages) { const o = by.get(p.slug); if (!o || p.saved > o.saved) by.set(p.slug, p); }
  // A review that moved leaves no copy at its old address.
  for (const p of [...by.values()]) for (const old of p.was) if (old !== p.slug && by.has(old) && by.get(old).saved <= p.saved) by.delete(old);
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

/** What Discord, X and others show when someone shares the link. */
function shareTags(p, base) {
  const url = `${base}/${p.slug}/`, tags = [["og:type", "article"], ["og:title", `${p.title} review`], ["og:url", url]];
  if (p.verdict) tags.push(["og:description", p.verdict]);
  if (p.cover) tags.push(["og:image", url + p.cover]);
  return tags.map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join("") + `<meta name="twitter:card" content="${p.cover ? "summary_large_image" : "summary"}">`;
}

const NAV_CSS = `<style>:root{color-scheme:only light}header:not(:has(+.cover)),.cover{background:linear-gradient(var(--top),var(--bg))}@media (max-width:40rem){.title>h1{grid-column:1/-1}.title>.score{grid-row:2}}figcaption q{display:block;font-size:.9375rem;font-style:italic;margin-top:.2rem}.all{margin:0 0 1.5rem;font-size:1rem}.all a{color:inherit}.nearby{max-width:var(--page,43rem);margin:clamp(3.5rem,8vw,6rem) auto 0;padding-inline:clamp(1.25rem,4vw,2.5rem);display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,16rem),1fr))}.nearby a{display:block;padding:1.25rem 1.5rem;border-radius:0 1.25rem 0 0;background:var(--top);color:var(--top-ink);font:800 1.5rem/1.2 var(--head,inherit);text-decoration:none}.nearby a:hover{text-decoration:underline}.nearby span{display:block;font:400 1rem/1.4 Literata,Georgia,serif;margin-bottom:.25rem}</style>`;
/** Add the links between reviews. `newer` and `older` are the neighbours in the front page's order. */
/** The site is always light, also for a page that was made with dark colours for dark screens. */
export const alwaysLight = (html) => html.replace(/@media \(prefers-color-scheme:\s*dark\)\{:root\{[^}]*\}\}/g, "").replace("color-scheme:light dark", "color-scheme:only light");

export function linked(p, newer, older, base) {
  const go = (label, x) => (x ? `<a href="../${x.slug}/"><span>${label}</span>${esc(x.title)}</a>` : "");
  const more = newer || older ? `<nav class="nearby" aria-label="More reviews">${go("Newer review", newer)}${go("Older review", older)}</nav>` : "";
  return alwaysLight(p.html)
    .replace("</head>", () => `${shareTags(p, base)}${NAV_CSS}</head>`)
    .replace(/<header>\s*<div>/, (m) => `${m}<p class="all"><a href="../">All reviews</a></p>`)
    .replace("</main>", () => `</main>${more}`);
}

export function frontPage(pages) {
  const font = pages.find((p) => p.font), heads = pages.find((p) => p.heads);
  const name = (p) => esc(p.title).replace(/ ([-–—]) /g, "\u00a0$1 ");
  const score = (p) => (p.score ? `<span class="score">${esc(/^\d{1,2}$/.test(p.score) && +p.score <= 10 ? `${p.score}/10` : p.score)}</span>` : "");
  // The newest review is the cover story. The others follow in a grid.
  const cover = (p) => `<article class="cover-story">${p.cover ? `<a href="${p.slug}/"><img src="${p.slug}/${p.cover}" alt="${esc(p.title)}"></a>` : ""}<div><p class="eyebrow">Latest review</p><a href="${p.slug}/"><h2>${name(p)}</h2></a>${p.verdict ? `<p class="lede">${esc(p.verdict)}</p>` : ""}<p class="meta">${score(p)}<span>${longDate(p.date)}</span></p></div></article>`;
  const entry = (p) => `<article><a href="${p.slug}/">${p.cover ? `<img src="${p.slug}/${p.cover}" alt="" loading="lazy">` : ""}<h2>${name(p)}</h2>${p.verdict ? `<p>${esc(p.verdict)}</p>` : ""}<p class="when">${score(p)}${longDate(p.date)}</p></a></article>`;
  const [newest, ...rest] = pages;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pink Yukari reviews games</title><meta property="og:title" content="Pink Yukari reviews games"><style>${font ? `@font-face{font-family:Literata;src:url("${font.slug}/${font.font}") format("woff2");font-weight:200 900;font-display:swap}` : ""}${heads ? `@font-face{font-family:Archivo;src:url("${heads.slug}/${heads.heads}") format("woff2");font-weight:650 900;font-display:swap}` : ""}
:root{color-scheme:only light;--bg:#fff8f8;--ink:#22191b;--soft:#5b494e;--accent:#a2195a;--top:#ffd9e3;--top-ink:#3e001d;--hot:#d81b60;--plate:#160a11;--head:Archivo,"Arial Narrow",Arial,sans-serif}
*{box-sizing:border-box}
body{margin:0;background:linear-gradient(var(--top) 8rem,var(--bg)) 0 0/100% 48rem no-repeat var(--bg);color:var(--ink);font:1.125rem/1.55 Literata,Georgia,"Noto Serif",serif;overflow-wrap:break-word;-webkit-text-size-adjust:100%}
.wrap{max-width:74rem;margin:0 auto;padding-inline:clamp(1.25rem,4vw,2.5rem)}
header{color:var(--top-ink);padding-top:clamp(1.75rem,4vw,3rem)}
.kicker{display:flex;justify-content:space-between;gap:1rem;font:750 .95rem/1.4 var(--head);letter-spacing:.14em;text-transform:uppercase}
.masthead{display:flex;align-items:center;gap:clamp(.75rem,3vw,1.75rem);margin:.35rem 0 0}
.masthead h1{font:900 clamp(3rem,10vw,7.5rem)/.92 var(--head);letter-spacing:-.035em;word-spacing:.08em;margin:0}
.masthead .bfly{width:clamp(2.5rem,7vw,5rem);color:var(--hot);flex:none}
.tagline{font-style:italic;font-size:clamp(1.1rem,2.4vw,1.45rem);margin:.6rem 0 0}
.rule{border:0;border-top:.45rem solid var(--plate);margin:1.4rem 0 0}
main{padding-block:clamp(1.75rem,4vw,3rem) 4rem}
a{color:inherit;text-decoration:none}
a:focus-visible{outline:3px solid var(--accent);outline-offset:6px;border-radius:12px}
a:hover h2{text-decoration:underline;text-decoration-thickness:.06em;text-underline-offset:.12em}
.cover-story{display:grid;gap:clamp(1.5rem,4vw,3.5rem)}
@media (min-width:60rem){.cover-story{grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);align-items:center}}
.cover-story img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border:clamp(.4rem,1vw,.7rem) solid var(--hot);border-radius:0 clamp(1.75rem,5vw,3.5rem)}
.eyebrow{font:800 .95rem/1.4 var(--head);letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin:0}
.cover-story h2{font:900 clamp(2.25rem,4.4vw,3.4rem)/1 var(--head);letter-spacing:-.03em;word-spacing:.08em;margin:.4rem 0 0;text-wrap:balance}
.lede{font-size:clamp(1.25rem,2.6vw,1.7rem);line-height:1.35;font-style:italic;margin:1rem 0 0;text-wrap:pretty}
.meta{display:flex;align-items:center;gap:1rem;margin-top:1.4rem;color:var(--soft)}
.score{background:var(--hot);color:#fff;font:900 2rem/1 var(--head);padding:.18em .32em .22em .28em;border-radius:0 .3em 0 0;letter-spacing:-.03em}
.more{margin-top:clamp(3rem,7vw,5rem)}
.more h3{font:850 1.5rem/1.1 var(--head);letter-spacing:.1em;text-transform:uppercase;margin:0 0 1.5rem}
.grid{display:grid;gap:clamp(2rem,5vw,3.5rem) 2rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,19rem),1fr))}
.grid img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;border:2px solid var(--plate);margin-bottom:1rem}
.grid h2{font:850 1.625rem/1.08 var(--head);letter-spacing:-.02em;margin:0;text-wrap:balance}
.grid p{margin:.5rem 0 0;text-wrap:pretty}
.grid .when{font-size:1rem;color:var(--soft)}
.grid .score{font-size:1.25rem;margin-right:.6rem}
footer{padding-block:0 3rem;color:var(--soft);font-style:italic}
</style></head>
<body><header><div class="wrap"><p class="kicker"><span>Aggy Exegesis</span><span>Vol. 1</span></p><div class="masthead"><h1>Pink Yukari</h1><svg class="bfly" viewBox="0 0 64 52" aria-hidden="true"><g fill="currentColor"><path d="M30 22C18 4 4 4 3 14c-1 9 12 13 27 10z"/><path d="M34 22c12-18 26-18 27-8 1 9-12 13-27 10z"/><path d="M30 28c-10 2-18 8-15 14 3 7 13 2 16-8z"/><path d="M34 28c10 2 18 8 15 14-3 7-13 2-16-8z"/><rect x="30" y="14" width="4" height="32" rx="2"/><path d="M31 14c-3-6-8-9-12-10M33 14c3-6 8-9 12-10" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/></g></svg></div><p class="tagline">Playtests, Reviews, and Clips to try help /agdg/ developers. Made with Aggy Exegesis.</p><hr class="rule"></div></header>
<main><div class="wrap">${newest ? cover(newest) : "<p>The first review is on its way.</p>"}${rest.length ? `<section class="more"><h3>More reviews</h3><div class="grid">${rest.map(entry).join("\n")}</div></section>` : ""}</div></main>
<footer><div class="wrap"><p>Thanks for reading.</p></div></footer></body></html>
`;
}

/** What stands at an address a review had before: it sends people to the new one. */
export const movedPage = (p, base) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(p.title)}</title><meta http-equiv="refresh" content="0;url=../${p.slug}/"><link rel="canonical" href="${base}/${p.slug}/">${shareTags(p, base)}</head>
<body><p>This review moved: <a href="../${p.slug}/">${esc(p.title)}</a></p></body></html>
`;

export function build(from, to, base) {
  const problems = [], pages = [];
  for (const f of readdirSync(from).filter((n) => /\.html?$/i.test(n) && !/^index\.html?$/i.test(n)).sort()) {
    try {
      const p = readPage(f, readFileSync(join(from, f), "utf8"), from); pages.push(p);
      if (p.missing.length) problems.push(`${f} is missing ${p.missing.length} of its clips or pictures. Upload it from Exegesis again`);
    }
    catch (e) { problems.push(`${f} was left out: ${e.message}.`); } // one bad file must not take the site down
  }
  const live = pickLatest(pages);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  live.forEach((p, i) => {
    mkdirSync(join(to, p.slug));
    writeFileSync(join(to, p.slug, "index.html"), linked(p, live[i - 1], live[i + 1], base));
    for (const f of p.files) writeFileSync(join(to, p.slug, f.name), f.data);
  });
  for (const p of live) for (const old of p.was) {
    if (existsSync(join(to, old))) continue; // another review lives there now
    mkdirSync(join(to, old)); writeFileSync(join(to, old, "index.html"), movedPage(p, base));
  }
  writeFileSync(join(to, "index.html"), frontPage(live));
  writeFileSync(join(to, ".nojekyll"), "");
  return { live, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [owner = "you", repo = "reviews"] = (process.env.GITHUB_REPOSITORY || "").split("/").filter(Boolean);
  const host = `${owner.toLowerCase()}.github.io`;
  const { live, problems } = build(".", "_site", `https://${host}${repo.toLowerCase() === host ? "" : `/${repo}`}`);
  for (const p of live) console.log(`${p.slug}/  ${p.title}`);
  for (const p of problems) console.log(`::warning::${p}`);
  console.log(`${live.length} review${live.length === 1 ? "" : "s"} on the site.`);
}
