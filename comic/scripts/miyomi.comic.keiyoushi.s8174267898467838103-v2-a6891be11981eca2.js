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

var CONFIG = {"baseUrl":"https://www.xn--l3c0azab5a2gta.com","language":"th","variant":null};
/* SPDX-License-Identifier: Apache-2.0
 * Adapted from Keiyoushi MangaThemesia.kt. Modified: synchronous SDK v1, portable CSS.
 * Only explicitly reviewed subclasses without overrides are bound in manifest.json.
 */
function mtImage(row, base) {
    var attrs = row.attrs, image = attrs["data-src"] || attrs["data-lazy-src"] || attrs.src || "";
    return image ? absolute(base, image.trim()) : undefined;
}
function mtDocument(url) { return requestText(absolute(CONFIG.baseUrl + "/", url), {Referer: CONFIG.baseUrl + "/"}); }
function mtIdentity(url) { return url.replace(/^https:\/\/[^/]+/, ""); }
function mtCatalog(query, page, order) {
    var url = CONFIG.baseUrl + "/manga/?page=" + page;
    if (query) url += "&title=" + encodeURIComponent(query);
    if (order) url += "&order=" + order;
    var doc = mtDocument(url);
    return {items: nodes(doc.body, ".utao .uta .imgu, .listupd .bs .bsx, .listo .bs .bsx").map(function (row) {
        var link = first(row.html, "a");
        if (!link.attrs.href) throw new Error("MangaThemesia item has no URL");
        return {url: mtIdentity(absolute(doc.url, link.attrs.href)), title: link.attrs.title || link.text,
            coverUrl: mtImage(first(row.html, "img"), doc.url)};
    }), hasNextPage: nodes(doc.body, "div.pagination .next, div.hpage .r").length > 0};
}
function getPopular(page) { return mtCatalog("", page, "popular"); }
function getLatest(page) { return mtCatalog("", page, "update"); }
function search(query, page) { return mtCatalog(query, page, ""); }
function getDetails(url) {
    var doc = mtDocument(url), detail = first(doc.body, "div.bigcontent, div.animefull, div.main-info, div.postbody");
    if (!detail.html) throw new Error("MangaThemesia details absent");
    var statusText = first(detail.html, ".infotable tr:contains(status) td:last-child, .tsinfo .imptdt:contains(status) i").text.toLowerCase();
    var status = /ongoing|on going|en curso|en cours|devam|berjalan|publishing/.test(statusText) ? "ongoing" : /completed|complet|finished|tamat|conclu/.test(statusText) ? "completed" : "unknown";
    return {url: url, title: first(detail.html, ".entry-title, .ts-breadcrumb li:last-child span").text,
        author: first(detail.html, ".infotable tr:contains(Author) td:last-child, .tsinfo .imptdt:contains(Author) i, .fmed b:contains(Author)+span").text,
        artist: first(detail.html, ".infotable tr:contains(Artist) td:last-child, .tsinfo .imptdt:contains(Artist) i").text,
        summary: first(detail.html, ".desc, .entry-content[itemprop=description]").text,
        coverUrl: mtImage(first(detail.html, ".infomanga > div[itemprop=image] img, .thumb img"), doc.url), status:status,
        genres:nodes(detail.html,"div.gnr a, .mgen a, .seriestugenre a").map(function(n) { return n.text; })};
}
function getChapters(url) {
    var doc = mtDocument(url);
    return nodes(doc.body, "div.bxcl li, div.cl li, #chapterlist li, ul li:has(div.chbox):has(div.eph-num)").map(function (row) {
        var link = first(row.html,"a"), name = first(row.html,".lch a, .chapternum").text || link.text;
        if (!link.attrs.href) throw new Error("Chapter has no URL");
        return {url:mtIdentity(absolute(doc.url,link.attrs.href)),name:name};
    });
}
function getPages(url) {
    var doc = mtDocument(url), pages = nodes(doc.body,"div#readerarea img").map(function(row) { return mtImage(row,doc.url); }).filter(function(u) { return !!u; });
    if (!pages.length) {
        var script = first(doc.body,"script[src^='data:text/javascript;base64,dHNfcmVhZGVyLnJ1bih7']");
        var text = script.attrs.src ? miyomi.base64Decode(script.attrs.src.split("base64,")[1]) : doc.body;
        var match = /["']?(?:images|imageUrls)["']?\s*[:=]\s*(\[.*?])/.exec(text);
        if (!match) throw new Error("No reader images; selector or challenge review required");
        pages = JSON.parse(match[1]).map(function(u) { return absolute(doc.url,u); });
    }
    return pages.map(function(u) { return {url:u,headers:{Referer:doc.url}}; });
}
