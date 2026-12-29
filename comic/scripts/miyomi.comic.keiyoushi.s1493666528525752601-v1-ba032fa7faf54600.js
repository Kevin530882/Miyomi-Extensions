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

var CONFIG = {"baseUrl":"https://mangadex.org","language":"zh-Hant","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from pinned Keiyoushi MangaDex.kt / Dto.kt. Modified: synchronous shared SDK v1.
 * Unavailable/external chapters are not offered. At-home addresses are resolved per getPages call.
 */
function mdLang() { return ({"zh-Hans":"zh","zh-Hant":"zh-hk",fil:"tl","pt-BR":"pt-br","es-419":"es-la"})[CONFIG.language] || CONFIG.language; }
function mdQuery(pairs) { return pairs.map(function(p) { return encodeURIComponent(p[0]) + "=" + encodeURIComponent(p[1]); }).join("&"); }
function mdAPI(path,pairs) {
    var data = requestJSON("https://api.mangadex.org" + path + (pairs && pairs.length ? "?" + mdQuery(pairs) : ""), {Accept:"application/json", "User-Agent":"Miyomi-shared-extension/1"});
    if (data.result && data.result !== "ok") throw new Error("MangaDex API rejected request");
    return data;
}
function mdLanguages(key) { return mdLang() === "all" ? [] : [[key,mdLang()]]; }
function mdRatings(all) {
    var ratings = ["safe","suggestive","erotica","pornographic"], level = miyomi.getPref("contentRatingLevel") || "erotica";
    if (!all) ratings = ratings.slice(0,Math.max(0,ratings.indexOf(level))+1);
    return ratings.map(function(r) { return ["contentRating[]",r]; });
}
function mdUUID(url) {
    var match = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.exec(url);
    if (!match) throw new Error("MangaDex v3/numeric identity needs an explicit migration");
    return match[0];
}
function mdLocalized(value) {
    value = value || {};
    return value[mdLang()] || value.en || value[Object.keys(value)[0]] || "";
}
function mdMedia(row) {
    var attrs = row.attributes || {}, rels = row.relationships || [], cover = rels.filter(function(r) { return r.type === "cover_art"; })[0];
    var title = attrs.title && attrs.title[mdLang()];
    if (!title) title = mdLocalized(attrs.title);
    if (!row.id || !title) throw new Error("MangaDex title identity absent");
    return {url:"/manga/" + row.id,title:cleanDescription(title), coverUrl:cover && cover.attributes && cover.attributes.fileName ? "https://uploads.mangadex.org/covers/" + row.id + "/" + cover.attributes.fileName + ".256.jpg" : undefined};
}
function mdPage(data) {
    if (!Array.isArray(data.data)) throw new Error("MangaDex catalogue absent");
    return {items:data.data.map(mdMedia), hasNextPage:data.offset + data.limit < data.total};
}
function mdList(page,query,popular) {
    var pairs = [["limit",20],["offset",20*(page-1)],["includes[]","cover_art"]].concat(mdLanguages("availableTranslatedLanguage[]"),mdRatings());
    if (query) pairs.push(["title",query.replace(/\s+/g," ").trim()]);
    pairs.push([popular ? "order[followedCount]" : "order[relevance]","desc"]);
    if (popular) {
        pairs.push(["hasAvailableChapters","true"]);
        pairs.push(["createdAtSince",new Date(Date.now()-30*24*60*60*1000).toISOString().slice(0,19)]);
    }
    return mdPage(mdAPI("/manga",pairs));
}
function getPopular(page) { return mdList(page,"",true); }
function search(query,page) { return mdList(page,query,false); }
function getLatest(page) {
    var data = mdAPI("/chapter",[["limit",100],["offset",100*(page-1)],["order[publishAt]","desc"],["includeFutureUpdates",0],["includeFuturePublishAt",0],["includeEmptyPages",0]].concat(mdLanguages("translatedLanguage[]"),mdRatings()));
    if (!Array.isArray(data.data)) throw new Error("MangaDex latest chapters absent");
    var ids = [];
    data.data.forEach(function(c) { (c.relationships || []).forEach(function(r) { if (r.type === "manga" && ids.indexOf(r.id) < 0) ids.push(r.id); }); });
    if (!ids.length) return {items:[],hasNextPage:data.offset+data.limit<data.total};
    var mangas = mdAPI("/manga",[["limit",ids.length],["includes[]","cover_art"]].concat(ids.map(function(id) { return ["ids[]",id]; }),mdRatings())).data;
    if (!Array.isArray(mangas)) throw new Error("MangaDex latest manga lookup absent");
    var byId = {}; mangas.forEach(function(m) { byId[m.id] = m; });
    return {items:ids.filter(function(id) { return !!byId[id]; }).map(function(id) { return mdMedia(byId[id]); }),hasNextPage:data.offset+data.limit<data.total};
}
function getDetails(url) {
    var data = mdAPI("/manga/" + mdUUID(url),[["includes[]","cover_art"],["includes[]","author"],["includes[]","artist"]]);
    var row = data.data, media = mdMedia(row), attr = row.attributes;
    media.url = url;
    media.summary = mdLocalized(attr.description);
    media.status = attr.status === "completed" ? "completed" : attr.status === "ongoing" ? "ongoing" : "unknown";
    media.genres = (attr.tags || []).map(function(t) { return mdLocalized(t.attributes && t.attributes.name); }).filter(function(t) { return !!t; });
    ["author","artist"].forEach(function(kind) { media[kind] = (row.relationships || []).filter(function(r) { return r.type === kind && r.attributes; }).map(function(r) { return r.attributes.name; }).join(", "); });
    return media;
}
function getChapters(url) {
    var offset = 0, output = [], data;
    do {
        data = mdAPI("/manga/" + mdUUID(url) + "/feed",[["limit",500],["offset",offset],["order[volume]","desc"],["order[chapter]","desc"],["includeFuturePublishAt",0],["includes[]","scanlation_group"],["includes[]","user"]].concat(mdLanguages("translatedLanguage[]"),mdRatings(true)));
        if (!Array.isArray(data.data) || !(data.limit > 0)) throw new Error("Invalid MangaDex chapter feed pagination");
        data.data.forEach(function(c) {
            var a = c.attributes;
            if (a.isUnavailable || (a.externalUrl && (a.pages === 0 || (a.pages === 1 && a.updatedAt !== a.readableAt)))) return;
            var pieces = [];
            if (a.volume) pieces.push("Vol. " + a.volume);
            if (a.chapter) pieces.push("Ch. " + a.chapter);
            if (a.title) pieces.push(a.title);
            output.push({url:"/chapter/" + c.id,name:pieces.join(" - ") || "Oneshot",number:a.chapter == null ? undefined : Number(a.chapter), scanlator:(c.relationships || []).filter(function(r) { return r.type === "scanlation_group" && r.id !== "00e03853-1b96-4f41-9542-c71b8692033b"; }).map(function(r) { return r.attributes ? r.attributes.name : ""; }).filter(function(n) { return !!n; }).join(", ")});
        });
        offset += data.limit;
        if (offset > 10000) throw new Error("MangaDex chapter feed exceeds shared request budget; no partial list returned");
    } while (offset < data.total);
    return output;
}
function getPages(url) {
    var data = mdAPI("/at-home/server/" + mdUUID(url), [["forcePort443","true"]]);
    if (!data.baseUrl || !data.chapter || !Array.isArray(data.chapter.data)) throw new Error("MangaDex at-home pages unavailable");
    var saver = miyomi.getPref("dataSaver") === true, pages = saver ? data.chapter.dataSaver : data.chapter.data;
    if (!Array.isArray(pages)) throw new Error("MangaDex requested page quality unavailable");
    return pages.map(function(name) { return {url:absolute(data.baseUrl + "/", (saver ? "/data-saver/" : "/data/") + data.chapter.hash + "/" + name),headers:{Referer:CONFIG.baseUrl + "/"}}; });
}
