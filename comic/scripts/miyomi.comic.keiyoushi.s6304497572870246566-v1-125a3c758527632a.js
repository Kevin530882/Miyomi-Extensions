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

var CONFIG = {"baseUrl":"https://hentaihand.com","language":"tr","options":{"languageIds":[13,41]},"variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from Keiyoushi HentaiHand.kt / Dto.kt and the two pinned language mappings.
 * Modified: synchronous SDK v1; native /en/comic/ and chapter-slug identities preserved.
 */
function hhAPI(path) {
    var headers = {Accept:"application/json", "X-Requested-With":"XMLHttpRequest", Referer:CONFIG.baseUrl + "/"};
    var token = miyomi.getPref("token");
    if (token) headers.Authorization = "Bearer " + token;
    var data = requestJSON(CONFIG.baseUrl + "/api/" + path,headers);
    if (!data || typeof data !== "object") throw new Error("Invalid HentaiHand response");
    return data;
}
function hhMedia(row) {
    if (!row.slug || !row.title) throw new Error("HentaiHand comic identity absent");
    return {url:"/en/comic/" + row.slug, title:row.title, coverUrl:row.image_url ? absolute(CONFIG.baseUrl + "/",row.image_url) : undefined};
}
function hhCatalog(query,page,sort) {
    var path = "comics?page=" + page;
    if (sort) path += "&sort=" + sort + "&order=desc&duration=all";
    if (query.trim()) {
        var trimmed = query.trim(), uris = ["tags","artists","characters"], resolved = false;
        for (var i=0;i<uris.length;i++) {
            try {
                var lookup = hhAPI(uris[i] + "?q=" + encodeURIComponent(trimmed));
                var exact = (lookup.data || []).filter(function(r) { return r.name.toLowerCase() === trimmed.toLowerCase(); })[0];
                if (exact) { path += "&" + uris[i] + "[0]=" + exact.id; resolved = true; break; }
            } catch(e) { /* Native plain-query fallback after a failed optional lookup. */ }
        }
        if (!resolved) path += "&q=" + encodeURIComponent(query);
    }
    (CONFIG.options.languageIds || []).forEach(function(id,i) { path += "&languages[" + (-i-1) + "]=" + id; });
    var result = hhAPI(path);
    if (!Array.isArray(result.data)) throw new Error("HentaiHand comic list absent");
    return {items:result.data.map(hhMedia),hasNextPage:!!result.next_page_url};
}
function getPopular(page) { return hhCatalog("",page,"popularity"); }
function getLatest(page) { return hhCatalog("",page,"uploaded_at"); }
function search(query,page) { return hhCatalog(query,page,"uploaded_at"); }
function hhSlug(url) { return url.replace(/^\/en\/comic\//, ""); }
function getDetails(url) {
    var row = hhAPI("comics/" + hhSlug(url)), media = hhMedia(row);
    media.url = url;
    media.author = (row.authors || row.artists || []).map(function(n) { return n.name; }).join(", ");
    media.artist = (row.artists || []).map(function(n) { return n.name; }).join(", ");
    media.summary = [row.description || "", row.category ? "Category: " + row.category.name : "", row.language ? "Language: " + row.language.name : ""].filter(function(s) { return !!s; }).join("\n\n");
    media.genres = (row.tags || []).concat(row.relationships || []).map(function(n) { return n.name; });
    media.status = row.status === "ongoing" || row.status === "onhold" ? "ongoing" : "completed";
    return media;
}
function getChapters(url) {
    var row = hhAPI("comics/" + hhSlug(url));
    if (!row.slug) throw new Error("HentaiHand chapter slug absent");
    return [{url:row.slug,name:"Chapter",number:1}];
}
function getPages(url) {
    var data = hhAPI("comics/" + url + "/images");
    if (!Array.isArray(data.images)) throw new Error("HentaiHand image list absent");
    return data.images.map(function(image) {
        return {url:absolute(CONFIG.baseUrl + "/",image.source_url),headers:{Referer:CONFIG.baseUrl + "/"}};
    });
}
