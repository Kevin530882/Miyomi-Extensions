/* SPDX-License-Identifier: Apache-2.0
 * Miyomi contributors: portable synchronous SDK v1 helpers, 2026.
 */
function absolute(base, value) {
    if (/^https:\/\//.test(value)) return value;
    if (/^\/\//.test(value)) return "https:" + value;
    if (/^[a-z]+:/i.test(value)) throw new Error("Unsupported URL scheme");
    var origin = /^(https:\/\/[^/]+)/.exec(base);
    if (!origin) throw new Error("HTTPS URL required");
    var path = value.charAt(0) === "/" ? value : base.replace(/[?#].*$/, "").replace(/[^/]*$/, "") + value;
    if (path.charAt(0) === "/") path = origin[1] + path;
    var pair = /^(https:\/\/[^/]+)([^?#]*)(.*)$/.exec(path), segments = [];
    pair[2].split("/").forEach(function (part) {
        if (part === "..") segments.pop();
        else if (part !== ".") segments.push(part);
    });
    return pair[1] + segments.join("/") + pair[3];
}
function requestText(url, headers) {
    var response = miyomi.request(url, "GET", headers || {}, null);
    if (!response.ok) throw new Error(response.error || ("HTTP " + response.status));
    return {body: response.body, url: response.finalUrl || url};
}
function requestJSON(url, headers) { return JSON.parse(requestText(url, headers).body); }
function nodes(html, selector) { return miyomi.queryAll(html, selector); }
function first(html, selector) { return nodes(html, selector)[0] || {text: "", html: "", attrs: {}}; }
function cleanDescription(html) {
    if (!html) return "";
    if (html.indexOf("<") < 0) return html;
    return nodes(html, "body").map(function (n) { return n.text; }).join(" ");
}

var CONFIG = {"baseUrl":"https://reader.gtothegreatsite.net","language":"it","options":{"forceHttps":false},"variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from Keiyoushi PizzaReader.kt / PizzaReaderDto.kt at the recorded input pin.
 * Modified: synchronous SDK v1; native comic/chapter URL identities retained.
 */
function prAPI(path) {
    var result = requestJSON(CONFIG.baseUrl.replace(/\/$/, "") + "/api" + path,
        {Accept:"application/json", "X-Requested-With":"XMLHttpRequest", Referer:CONFIG.baseUrl + "/"});
    if (!result || typeof result !== "object") throw new Error("Invalid PizzaReader response");
    return result;
}
function prURL(value) { return absolute(CONFIG.baseUrl + "/",CONFIG.options.forceHttps ? value.replace(/^http:\/\//,"https://") : value); }
function prMedia(row) {
    if (!row || !row.url || !row.title) throw new Error("PizzaReader comic identity absent");
    return {url:row.url, title:row.title, coverUrl:row.thumbnail ? prURL(row.thumbnail) : undefined};
}
function prList(path, latest) {
    var rows = prAPI(path).comics;
    if (!Array.isArray(rows)) throw new Error("PizzaReader comic list absent");
    if (latest) rows = rows.filter(function(r) { return r.last_chapter; }).sort(function(a,b) {
        return String(b.last_chapter.published_on).localeCompare(String(a.last_chapter.published_on));
    }).slice(0,10);
    return {items:rows.map(prMedia), hasNextPage:false};
}
function getPopular(page) { return page > 1 ? {items:[],hasNextPage:false} : prList("/comics",false); }
function getLatest(page) { return page > 1 ? {items:[],hasNextPage:false} : prList("/comics",true); }
function search(query,page) { return page > 1 ? {items:[],hasNextPage:false} : prList("/search/" + encodeURIComponent(query),false); }
function prComic(url) {
    var row = prAPI(url).comic;
    if (!row) throw new Error("PizzaReader details absent");
    return row;
}
function getDetails(url) {
    var row = prComic(url), media = prMedia(row), status = String(row.status || "").slice(0,7);
    media.url = url;
    media.author = row.author || undefined;
    media.artist = row.artist || undefined;
    media.summary = cleanDescription(row.description || "");
    media.genres = (row.genres || []).map(function(g) { return g.name; });
    media.status = /^(In cors|On goin)/.test(status) ? "ongoing" : /^(Complet|Conclus|Conclud)/.test(status) ? "completed" : /^(Licenzi|License)/.test(status) ? "licensed" : "unknown";
    return media;
}
function getChapters(url) {
    var chapters = prComic(url).chapters;
    if (!Array.isArray(chapters)) throw new Error("PizzaReader chapter list absent");
    return chapters.map(function(c) {
        if (!c.url) throw new Error("PizzaReader chapter identity absent");
        return {url:c.url, name:c.full_title || "Chapter", number:c.chapter == null ? undefined : Number(c.chapter) + Number("0." + (c.subchapter || "0")),
            scanlator:(c.teams || []).filter(function(t) { return !!t; }).map(function(t) { return t.name; }).join(", ")};
    });
}
function getPages(url) {
    var chapter = prAPI(url).chapter;
    if (!chapter || !Array.isArray(chapter.pages)) throw new Error("PizzaReader pages absent");
    return chapter.pages.map(function(page) { return {url:prURL(page), headers:{Referer:CONFIG.baseUrl + "/"}}; });
}
